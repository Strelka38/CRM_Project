import assert from "node:assert/strict";
import {
  buildSmtpData,
  isAppPassword,
  isSmtpComplete,
  normalizeAppPassword,
  smtpCode,
} from "./gmail-smtp";
import { TELEGRAM_WORKER_SCRIPT } from "./telegram-worker-script";
import { isPublicTelegramOrigin, isTelegramBotToken, parseStartCode, parseWorkerOrigin, telegramApiUrl } from "./telegram-api";

assert.equal(normalizeAppPassword("abcd efgh ijkl mnop"), "abcdefghijklmnop");
assert.equal(isAppPassword("ABCD-EFGH-IJKL-MNOP"), true);
assert.equal(isAppPassword("too-short"), false);
assert.equal(isAppPassword("abcdefghijklmnopq"), false);

const token = "123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw";
assert.equal(isTelegramBotToken(token), true);
assert.equal(isTelegramBotToken("not-a-token"), false);

assert.equal(
  parseWorkerOrigin("https://tg.example.workers.dev/"),
  "https://tg.example.workers.dev",
);
assert.equal(parseWorkerOrigin("https://tg.example.workers.dev/bot"), null);
assert.equal(parseWorkerOrigin("http://evil.example"), null);
assert.equal(parseWorkerOrigin(""), "");

assert.equal(
  telegramApiUrl(token, "getMe", "https://tg.example.workers.dev"),
  `https://tg.example.workers.dev/bot${token}/getMe`,
);
assert.equal(
  telegramApiUrl(token, "getMe", ""),
  `https://api.telegram.org/bot${token}/getMe`,
);

assert.equal(isSmtpComplete("250-PIPELINING\r\n250 OK\r\n"), true);
assert.equal(isSmtpComplete("250-PIPELINING\r\n"), false);
assert.equal(smtpCode("334 VXNlcm5hbWU6\r\n"), 334);

const data = buildSmtpData({
  from: "crm@gmail.com",
  to: "user@example.com",
  subject: "Подтвердите почту",
  text: ".secret\nвторая",
});
assert.match(data, /Subject: =\?UTF-8\?B\?/);
assert.match(data, /\r\n\.\.secret\r\nвторая/);
assert.match(TELEGRAM_WORKER_SCRIPT, /https:\/\/api\.telegram\.org/);
assert.match(TELEGRAM_WORKER_SCRIPT, /startsWith\("\/bot"\)/);

assert.equal(parseStartCode("/start abc_DEF-12"), "abc_DEF-12");
assert.equal(parseStartCode("/start@CrmBot abc_DEF-12"), "abc_DEF-12");
assert.equal(parseStartCode("просто текст"), null);
assert.equal(parseStartCode("/start"), null);
assert.equal(isPublicTelegramOrigin("https://bsg-crm.ru"), true);
assert.equal(isPublicTelegramOrigin("http://127.0.0.1:3000"), false);
assert.equal(isPublicTelegramOrigin("https://localhost"), false);

console.log("channel-settings.test.ts ok");
