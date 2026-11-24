import tls from "node:tls";

/** Пароль приложения Google: 16 букв, пробелы и дефисы не считаются. */
export function normalizeAppPassword(raw: string): string {
  return raw.replace(/[\s-]/g, "").toLowerCase();
}

export function isAppPassword(raw: string): boolean {
  return /^[a-z]{16}$/.test(normalizeAppPassword(raw));
}

export function isSmtpComplete(text: string): boolean {
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  const last = lines.at(-1);
  return Boolean(last && /^\d{3} /.test(last));
}

export function smtpCode(text: string): number {
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  const last = lines.at(-1) ?? "";
  return Number(last.slice(0, 3));
}

export function encodeMailHeader(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

export function buildSmtpData(opts: {
  from: string;
  to: string;
  subject: string;
  text: string;
}): string {
  const body = opts.text.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
  return [
    `From: ${encodeMailHeader("CRM")} <${opts.from}>`,
    `To: ${opts.to}`,
    `Subject: ${encodeMailHeader(opts.subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    body,
  ].join("\r\n");
}

function expectCode(text: string, code: number) {
  const got = smtpCode(text);
  if (got !== code) {
    const brief = text.replace(/\s+/g, " ").slice(0, 180);
    throw new Error(`SMTP ${got}: ${brief}`);
  }
}

export async function sendGmailSmtp(opts: {
  user: string;
  appPassword: string;
  to: string;
  subject: string;
  text: string;
}): Promise<void> {
  const user = opts.user.trim();
  const password = normalizeAppPassword(opts.appPassword);
  const payload = buildSmtpData({
    from: user,
    to: opts.to.trim(),
    subject: opts.subject,
    text: opts.text,
  });

  await new Promise<void>((resolve, reject) => {
    let buf = "";
    const waiters: Array<(text: string) => void> = [];
    const socket = tls.connect({
      host: "smtp.gmail.com",
      port: 465,
      servername: "smtp.gmail.com",
    });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("SMTP: сервер Google не ответил"));
    }, 20_000);

    function take(): Promise<string> {
      if (isSmtpComplete(buf)) {
        const text = buf;
        buf = "";
        return Promise.resolve(text);
      }
      return new Promise((res) => waiters.push(res));
    }

    socket.on("data", (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      if (isSmtpComplete(buf) && waiters.length > 0) {
        const text = buf;
        buf = "";
        waiters.shift()?.(text);
      }
    });
    socket.on("error", (err) => {
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error("SMTP: ошибка соединения"));
    });

    void (async () => {
      try {
        expectCode(await take(), 220);
        socket.write("EHLO crm.local\r\n");
        expectCode(await take(), 250);
        socket.write("AUTH LOGIN\r\n");
        expectCode(await take(), 334);
        socket.write(`${Buffer.from(user).toString("base64")}\r\n`);
        expectCode(await take(), 334);
        socket.write(`${Buffer.from(password).toString("base64")}\r\n`);
        expectCode(await take(), 235);
        socket.write(`MAIL FROM:<${user}>\r\n`);
        expectCode(await take(), 250);
        socket.write(`RCPT TO:<${opts.to.trim()}>\r\n`);
        expectCode(await take(), 250);
        socket.write("DATA\r\n");
        expectCode(await take(), 354);
        socket.write(`${payload}\r\n.\r\n`);
        expectCode(await take(), 250);
        socket.write("QUIT\r\n");
        clearTimeout(timer);
        socket.end();
        resolve();
      } catch (err) {
        clearTimeout(timer);
        socket.destroy();
        reject(err instanceof Error ? err : new Error("Не удалось отправить письмо"));
      }
    })();
  });
}
