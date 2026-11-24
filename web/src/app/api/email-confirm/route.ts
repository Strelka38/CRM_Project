import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { confirmEmailToken } from "@/lib/email-confirm";

const schema = z.object({
  token: z.string().min(20),
});

export async function POST(req: NextRequest) {
  try {
    const body = schema.parse(await req.json());
    const result = await confirmEmailToken(body.token);
    if (!result.ok) {
      return NextResponse.json(
        { error: "Ссылка недействительна или устарела" },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true, email: result.email });
  } catch {
    return NextResponse.json(
      { error: "Ссылка недействительна или устарела" },
      { status: 400 },
    );
  }
}
