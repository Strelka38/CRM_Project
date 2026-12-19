import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  parseExportTemplateSettings,
  resolveDefaultTemplateId,
  templateNameError,
  type ExportTemplate,
  type PersonalExportStore,
} from "@/lib/export/export-templates";
import {
  loadPersonalExportStore,
  mutatePersonalExportStore,
} from "@/lib/export/export-templates-personal";
import { requireManager } from "@/lib/session";

function jsonStore(userId: string, store: PersonalExportStore) {
  return NextResponse.json({
    templates: store.templates,
    defaultTemplateId: store.defaultTemplateId,
    userId,
  });
}

export async function GET() {
  try {
    const session = await requireManager();
    const store = await loadPersonalExportStore(session.user.id);
    return jsonStore(session.user.id, store);
  } catch (error) {
    if (error instanceof Response) return error;
    console.error("[GET /api/export-templates]", error);
    return NextResponse.json({ error: "Не удалось загрузить шаблоны" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireManager();
    const body: unknown = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
    }
    const rec = body as Record<string, unknown>;
    const name = typeof rec.name === "string" ? rec.name.trim() : "";
    const comment = typeof rec.comment === "string" ? rec.comment.trim().slice(0, 200) : "";
    const note = typeof rec.note === "string" ? rec.note.trim().slice(0, 4000) : "";
    const settings = parseExportTemplateSettings(rec.settings);

    const saved = await mutatePersonalExportStore(session.user.id, (store) => {
      const error = templateNameError(name, store.templates);
      if (error) return { error, status: 400 };
      const template: ExportTemplate = {
        id: randomUUID(),
        name,
        comment,
        note,
        settings,
      };
      return {
        store: { ...store, templates: [...store.templates, template] },
        result: template,
      };
    });

    if ("error" in saved) {
      return NextResponse.json({ error: saved.error }, { status: saved.status });
    }
    return NextResponse.json({
      template: saved.result,
      templates: saved.store.templates,
      defaultTemplateId: saved.store.defaultTemplateId,
      userId: session.user.id,
    });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error("[POST /api/export-templates]", error);
    return NextResponse.json({ error: "Не удалось сохранить шаблон" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireManager();
    const body: unknown = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
    }
    const rec = body as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    const wantsDefault = typeof rec.defaultTemplateId === "string";

    if (!id && !wantsDefault) {
      return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
    }
    if (id === "standard" && (rec.name || rec.comment || rec.note || rec.settings)) {
      return NextResponse.json({ error: "Этот шаблон нельзя изменить так" }, { status: 400 });
    }

    const saved = await mutatePersonalExportStore(session.user.id, (store) => {
      let templates = store.templates;
      let defaultTemplateId = store.defaultTemplateId;

      if (id && id !== "standard") {
        const current = templates.find((item) => item.id === id);
        if (!current) return { error: "Шаблон не найден", status: 404 };
        const name = typeof rec.name === "string" ? rec.name.trim() : current.name;
        const error = templateNameError(
          name,
          templates.filter((item) => item.id !== id),
        );
        if (error) return { error, status: 400 };
        const comment =
          typeof rec.comment === "string" ? rec.comment.trim().slice(0, 200) : current.comment;
        const note =
          typeof rec.note === "string" ? rec.note.trim().slice(0, 4000) : current.note;
        const settings =
          rec.settings && typeof rec.settings === "object"
            ? parseExportTemplateSettings(rec.settings)
            : current.settings;
        templates = templates.map((item) =>
          item.id === id ? { ...item, name, comment, note, settings } : item,
        );
      } else if (id === "standard" && !wantsDefault) {
        return { error: "Этот шаблон нельзя изменить так", status: 400 };
      }

      if (wantsDefault) {
        defaultTemplateId = resolveDefaultTemplateId(
          String(rec.defaultTemplateId),
          templates,
        );
      }

      return {
        store: { templates, defaultTemplateId },
        result: true,
      };
    });

    if ("error" in saved) {
      return NextResponse.json({ error: saved.error }, { status: saved.status });
    }
    return jsonStore(session.user.id, saved.store);
  } catch (error) {
    if (error instanceof Response) return error;
    console.error("[PATCH /api/export-templates]", error);
    return NextResponse.json({ error: "Не удалось сохранить шаблон" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await requireManager();
    const id = req.nextUrl.searchParams.get("id")?.trim() || "";
    if (!id || id === "standard") {
      return NextResponse.json({ error: "Этот шаблон нельзя удалить" }, { status: 400 });
    }
    const saved = await mutatePersonalExportStore(session.user.id, (store) => {
      const templates = store.templates.filter((item) => item.id !== id);
      const defaultTemplateId =
        store.defaultTemplateId === id ? "standard" : store.defaultTemplateId;
      return {
        store: { templates, defaultTemplateId },
        result: true,
      };
    });
    if ("error" in saved) {
      return NextResponse.json({ error: saved.error }, { status: saved.status });
    }
    return jsonStore(session.user.id, saved.store);
  } catch (error) {
    if (error instanceof Response) return error;
    console.error("[DELETE /api/export-templates]", error);
    return NextResponse.json({ error: "Не удалось удалить шаблон" }, { status: 500 });
  }
}
