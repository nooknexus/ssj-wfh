import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { db } from "@/server/db";
import { authenticateWithMOPH } from "@/lib/sso";
import { authenticateWithThaiD } from "@/lib/thaid";
import { authenticateWithLine } from "@/lib/line-login";
import { deriveNonce, readSignedState } from "@/lib/signed-state";
import { LINE_STATE_MAX_AGE_MS, LINE_STATE_PURPOSE, isLineLoginEnabled } from "@/server/services/line-account";
import { authLog } from "@/lib/auth-log";
import { normalizeRoles } from "@/lib/roles";
import { buildNewUserFlex, sendMorPromNotify } from "@/lib/morprom-notify";

function compact<T extends Record<string, unknown>>(value: T) {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;
}

function toSessionUser(user: {
  email: string | null;
  id: number;
  name_eng: string | null;
  name_th: string | null;
  status: string;
}) {
  return {
    id: user.id.toString(),
    name: user.name_th ?? user.name_eng ?? "ไม่ระบุชื่อ",
    email: user.email,
    status: user.status,
  };
}

/**
 * แลกรหัสกับระบบ SSO ภายนอก ถ้าล้มเหลวให้บันทึกสาเหตุจริงไว้ใน log ของ server
 * แล้วส่งรหัส error ที่หน้า login แปลเป็นข้อความให้ผู้ใช้ได้ (ไม่ส่งรายละเอียดภายในไปที่ URL)
 */
async function exchangeWithProvider<T>(provider: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    authLog("error", `${provider} sign-in failed:`, error);
    throw new Error("sso_exchange_failed");
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      id: "moph-sso",
      name: "MOPH ProviderID",
      credentials: {
        code: { label: "Authorization Code", type: "text" },
      },
      async authorize(credentials) {
        const code = credentials?.code?.trim();
        if (!code) return null;

        const profile = await exchangeWithProvider("MOPH ProviderID", () => authenticateWithMOPH(code));
        if (!profile.username && !profile.providerId) {
          return null;
        }

        const lookups: Array<
          | { provider_id: string }
          | { username: string }
          | { hash_cid: string }
        > = [];

        if (profile.providerId) {
          lookups.push({ provider_id: profile.providerId });
        }
        if (profile.username) {
          lookups.push({ username: profile.username });
        }
        if (profile.hashCid) {
          lookups.push({ hash_cid: profile.hashCid });
        }

        const existingUser =
          lookups.length > 0
            ? await db.user.findFirst({
                where: {
                  OR: lookups,
                },
              })
            : null;

        const userData = compact({
          provider_id: profile.providerId,
          username: profile.username,
          hash_cid: profile.hashCid,
          name_th: profile.nameTh,
          name_eng: profile.nameEng,
          email: profile.email,
          title_th: profile.titleTh,
          position: profile.position,
          hcode: profile.hcode,
          hname: profile.hname,
        });

        if (!existingUser) {
          const registrationEnabled = await db.systemSetting.findFirst({
            where: { setting_key: "allow_registration" }
          });
          
          if (registrationEnabled?.setting_value === "false") {
            throw new Error("registration_disabled");
          }
        }

        const user = existingUser
          ? await db.user.update({
              where: { id: existingUser.id },
              data: userData,
            })
          : await db.user.create({
              data: {
                ...userData,
                role: "staff",
                status: "pending",
              },
            });

        if (!existingUser) {
          // แจ้งผู้ดูแลในกลุ่ม MorProm ไม่รอผล การแจ้งเตือนล้มต้องไม่ทำให้เข้าสู่ระบบไม่ได้
          void sendMorPromNotify({
            messages: [
              buildNewUserFlex({
                titleTh: user.title_th,
                nameTh: user.name_th,
                nameEng: user.name_eng,
                position: user.position,
                hname: user.hname,
                registeredAt: new Date(),
              }),
            ],
          });
        }

        return toSessionUser(user);
      },
    }),
    CredentialsProvider({
      id: "thaid-sso",
      name: "ThaiD",
      credentials: {
        code: { label: "Authorization Code", type: "text" },
        redirectUri: { label: "Redirect URI", type: "text" },
      },
      async authorize(credentials) {
        const code = credentials?.code?.trim();
        const redirectUri = credentials?.redirectUri?.trim();
        if (!code || !redirectUri) return null;

        const profile = await exchangeWithProvider("ThaiD", () => authenticateWithThaiD({ code, redirectUri }));
        if (!profile.pid) {
          return null;
        }

        const existingUser = await db.user.findFirst({
          where: { username: profile.pid },
        });

        if (!existingUser) {
          throw new Error("thaid_user_not_registered");
        }

        const user = await db.user.update({
          where: { id: existingUser.id },
          data: compact({
            username: profile.pid,
            name_th: profile.nameTh,
            name_eng: profile.nameEng,
            email: profile.email,
            title_th: profile.titleTh,
          }),
        });

        return toSessionUser(user);
      },
    }),
    CredentialsProvider({
      id: "line-sso",
      name: "LINE",
      credentials: {
        code: { label: "Authorization Code", type: "text" },
        state: { label: "State", type: "text" },
        redirectUri: { label: "Redirect URI", type: "text" },
      },
      async authorize(credentials) {
        const code = credentials?.code?.trim();
        const state = credentials?.state?.trim();
        const redirectUri = credentials?.redirectUri?.trim();
        const secret = process.env.NEXTAUTH_SECRET;
        if (!code || !state || !redirectUri || !secret) return null;

        if (!(await isLineLoginEnabled(db))) {
          throw new Error("line_disabled");
        }

        // ตรวจ state ซ้ำที่นี่ด้วย กันการเรียก provider ตรง ๆ โดยไม่ผ่าน callback
        const purpose = LINE_STATE_PURPOSE.login;
        if (!readSignedState({ state, secret, purpose, maxAgeMs: LINE_STATE_MAX_AGE_MS })) {
          throw new Error("line_state_mismatch");
        }

        const profile = await exchangeWithProvider("LINE", () =>
          authenticateWithLine({ code, redirectUri, nonce: deriveNonce(state, secret, purpose) }),
        );

        // LINE ระบุตัวบุคลากรเองไม่ได้ ต้องเป็นบัญชี LINE ที่ผู้ใช้เชื่อมไว้แล้วเท่านั้น
        const user = await db.user.findUnique({ where: { line_user_id: profile.userId } });
        if (!user) {
          authLog("warn", "LINE sign-in refused: this LINE account is not linked to any user");
          throw new Error("line_not_linked");
        }

        return toSessionUser(user);
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.status = user.status;
        token.name = user.name;
        token.email = user.email;
      }

      if (token.id) {
        const currentUser = await db.user.findUnique({
          where: { id: Number(token.id) },
          select: {
            email: true,
            id: true,
            name_eng: true,
            name_th: true,
            status: true,
            roles: { select: { role: true } },
          },
        });

        if (currentUser) {
          token.id = currentUser.id.toString();
          token.name = currentUser.name_th ?? currentUser.name_eng ?? token.name;
          token.email = currentUser.email ?? token.email;
          token.roles = normalizeRoles(currentUser.roles.map((item) => item.role));
          token.status = currentUser.status;
        }

        // Check session timeout
        const timeoutSetting = await db.systemSetting.findFirst({
          where: { setting_key: "session_timeout" }
        });
        const timeoutMinutes = parseInt(timeoutSetting?.setting_value || "60");
        
        const now = Math.floor(Date.now() / 1000);
        const lastActive = (token.lastActive as number) || (token.iat as number);
        
        if (now - lastActive > timeoutMinutes * 60) {
          return {};
        }
        
        token.lastActive = now;
      }

      return token;
    },
    async session({ session, token }) {
      if (!token?.id) {
        // ไม่มีผู้ใช้ใน token (เช่น session หมดเวลาตาม session_timeout): ส่ง object ว่าง
        // next-auth ถือว่า {} คือ "ไม่มี session" ทั้งฝั่ง client และ getServerSession
        // ห้ามคืน null เพราะ client ของ next-auth เรียก Object.keys(null) แล้วเกิด CLIENT_FETCH_ERROR
        return {} as typeof session;
      }

      if (session.user) {
        session.user.id = token.id;
        session.user.name = token.name ?? session.user.name;
        session.user.email = token.email ?? session.user.email;
        session.user.roles = normalizeRoles(token.roles);
        session.user.status = token.status;
      }
      return session;
    }
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
  secret: process.env.NEXTAUTH_SECRET,
};
