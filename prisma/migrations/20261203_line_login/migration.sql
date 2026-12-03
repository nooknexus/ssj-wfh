-- เข้าสู่ระบบด้วย LINE: ผูก userId ของ LINE กับผู้ใช้ (หนึ่ง LINE ต่อหนึ่งผู้ใช้)
ALTER TABLE `users`
    ADD COLUMN `line_user_id` VARCHAR(64) NULL,
    ADD COLUMN `line_linked_at` DATETIME(3) NULL;

CREATE UNIQUE INDEX `users_line_user_id_key` ON `users`(`line_user_id`);
