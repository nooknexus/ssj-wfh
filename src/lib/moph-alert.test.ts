import { describe, expect, it } from "vitest";
import { WFH_APP_URL, getCheckInReminderFlexMessage, getCheckOutReminderFlexMessage } from "./moph-alert";

describe("reminder flex messages", () => {
  it.each([
    ["check-in", getCheckInReminderFlexMessage],
    ["check-out", getCheckOutReminderFlexMessage],
  ])("%s reminder has a button that opens the WFH site", (_, build) => {
    const button = build().contents.footer.contents[0];
    expect(button).toMatchObject({ type: "button", action: { type: "uri", uri: "https://wfh.plkhealth.go.th/" } });
    expect(button.action.uri).toBe(WFH_APP_URL);
    // LINE จำกัด label ของปุ่มไว้ 40 ตัวอักษร
    expect(button.action.label.length).toBeLessThanOrEqual(40);
  });
});
