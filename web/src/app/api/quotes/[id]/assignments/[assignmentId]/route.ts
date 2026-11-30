import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  canSeeAssignmentPay,
  requireAssignmentManager,
} from "@/lib/session";
import {
  mountDutyFlags,
  serializeAssignmentPay,
} from "@/lib/quote-assignments";
import { ensureFreelancerByName } from "@/lib/freelancer-directory";
import { quoteZoneIdOrNull } from "@/lib/quote-assignment-slots";
import { normDayIndex } from "@/lib/quote-assignment-days";
import { catalogOwnerZod } from "@/lib/zod-enums";

const companyEnum = catalogOwnerZod;

const patchSchema = z.object({
  payMode: z.enum(["SHIFT", "HOURLY"]).optional(),
  hours: z.number().nonnegative().nullable().optional(),
  rateOverride: z.number().nonnegative().nullable().optional(),
  /** Демонтаж отдельной суммой, когда монтажник был и на монтаже, и на демонтаже. */
  demontageAmount: z.number().nonnegative().optional(),
  /** Коэффициент смены. null — снова 1. */
  payCoef: z.number().positive().max(20).nullable().optional(),
  specialtyId: z.string().min(1).optional(),
  freelancerName: z.string().optional(),
  owners: z.array(companyEnum).optional(),
  kind: z.enum(["EVENT", "MOUNT"]).optional(),
  userId: z.string().min(1).nullable().optional(),
  isFreelancer: z.boolean().optional(),
  zoneId: z.string().min(1).nullable().optional(),
  dayIndex: z.number().int().min(1).nullable().optional(),
  onMount: z.boolean().optional(),
  onDemount: z.boolean().optional(),
});

const userSelect = {
  id: true,
  name: true,
  email: true,
  firstName: true,
  lastName: true,
  owners: true,
} as const;

export async function PATCH(
  req: NextRequest,
  {
    params,
  }: { params: Promise<{ id: string; assignmentId: string }> },
) {
  try {
    const session = await requireAssignmentManager();
    const showPay = canSeeAssignmentPay(session.user.role, session.permissions);
    const { id, assignmentId } = await params;
    const body = patchSchema.parse(await req.json());

    const existing = await prisma.quoteAssignment.findFirst({
      where: { id: assignmentId, quoteId: id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const wantsPayChange =
      body.payMode !== undefined ||
      body.hours !== undefined ||
      body.rateOverride !== undefined ||
      body.demontageAmount !== undefined ||
      body.payCoef !== undefined;
    if (wantsPayChange && !showPay) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const specialtyId = body.specialtyId ?? existing.specialtyId;
    const kind = body.kind ?? existing.kind;
    const zoneId =
      body.zoneId === undefined
        ? existing.zoneId
        : await quoteZoneIdOrNull(prisma, id, body.zoneId);
    const dayIndex =
      kind === "MOUNT"
        ? null
        : body.dayIndex !== undefined
          ? normDayIndex(body.dayIndex)
          : existing.dayIndex;
    let nextUserId =
      body.userId !== undefined ? body.userId : existing.userId;
    let nextIsFreelancer =
      body.isFreelancer !== undefined
        ? body.isFreelancer
        : existing.isFreelancer;

    if (body.userId === null) {
      nextUserId = null;
      if (body.isFreelancer === undefined) nextIsFreelancer = false;
    }
    if (nextIsFreelancer) nextUserId = null;

    const specialty = await prisma.specialty.findUnique({
      where: { id: specialtyId },
      select: { id: true, active: true, hourlyRate: true, shiftRate: true },
    });
    if (!specialty) {
      return NextResponse.json(
        { error: "Должность не найдена" },
        { status: 400 },
      );
    }
    if (
      body.specialtyId &&
      body.specialtyId !== existing.specialtyId &&
      !specialty.active
    ) {
      return NextResponse.json(
        { error: "Должность не найдена" },
        { status: 400 },
      );
    }

    let hourlyRate = specialty.hourlyRate;
    let shiftRate = specialty.shiftRate;

    if (nextUserId && !nextIsFreelancer) {
      const userSpec = await prisma.userSpecialty.findUnique({
        where: {
          userId_specialtyId: {
            userId: nextUserId,
            specialtyId,
          },
        },
      });
      if (userSpec) {
        hourlyRate = userSpec.hourlyRate;
        shiftRate = userSpec.shiftRate;
      }
    }

    const payMode = nextIsFreelancer || !nextUserId
      ? "SHIFT"
      : (body.payMode ?? existing.payMode);

    const duty =
      kind === "MOUNT"
        ? mountDutyFlags({
            onMount: body.onMount ?? existing.onMount,
            onDemount: body.onDemount ?? existing.onDemount,
          })
        : { onMount: existing.onMount, onDemount: existing.onDemount };

    const updated = await prisma.quoteAssignment.update({
      where: { id: assignmentId },
      data: {
        specialtyId,
        kind,
        zoneId,
        dayIndex,
        userId: nextUserId,
        isFreelancer: nextIsFreelancer,
        payMode,
        onMount: duty.onMount,
        onDemount: duty.onDemount,
        hours:
          nextIsFreelancer || !nextUserId
            ? null
            : body.hours !== undefined
              ? body.hours
              : payMode === "HOURLY"
                ? existing.hours
                : null,
        rateOverride:
          body.rateOverride !== undefined
            ? body.rateOverride
            : existing.rateOverride,
        ...(body.demontageAmount !== undefined
          ? { demontageAmount: body.demontageAmount }
          : {}),
        ...(body.payCoef !== undefined ? { payCoef: body.payCoef } : {}),
        freelancerName:
          body.freelancerName !== undefined
            ? body.freelancerName.trim()
            : nextIsFreelancer
              ? existing.freelancerName
              : "",
        owners: body.owners !== undefined ? body.owners : undefined,
      },
      include: {
        user: { select: userSelect },
        specialty: { select: { id: true, name: true } },
        zone: { select: { id: true, name: true } },
      },
    });

    if (updated.isFreelancer) {
      await ensureFreelancerByName(updated.freelancerName);
    }

    const full = serializeAssignmentPay({
      ...updated,
      user: updated.user
        ? {
            ...updated.user,
            specialties: [
              {
                specialtyId: updated.specialtyId,
                hourlyRate,
                shiftRate,
              },
            ],
          }
        : null,
    });

    if (!showPay) {
      return NextResponse.json({
        ...full,
        hours: null,
        rateOverride: null,
        payCoef: null,
        bonus: 0,
        montageAmount: 0,
        demontageAmount: 0,
        hourlyRate: 0,
        shiftRate: 0,
        pay: 0,
      });
    }
    return NextResponse.json(full);
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: e.flatten() }, { status: 400 });
    }
    if (
      e &&
      typeof e === "object" &&
      "code" in e &&
      (e as { code: string }).code === "P2002"
    ) {
      return NextResponse.json(
        { error: "У этого сотрудника уже есть такая должность на мероприятии" },
        { status: 409 },
      );
    }
    throw e;
  }
}

export async function DELETE(
  _req: NextRequest,
  {
    params,
  }: { params: Promise<{ id: string; assignmentId: string }> },
) {
  try {
    await requireAssignmentManager();
    const { id, assignmentId } = await params;
    const existing = await prisma.quoteAssignment.findFirst({
      where: { id: assignmentId, quoteId: id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    await prisma.quoteAssignment.delete({ where: { id: assignmentId } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
}
