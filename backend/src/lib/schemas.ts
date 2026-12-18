import { z } from 'zod';

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

export const uuidSchema = z.uuid('Must be a valid UUID.');

export const emailSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
  z.email('Enter a valid email address.').max(254, 'Email is too long.'),
);

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be at most 72 characters.');

export const nameSchema = z
  .string()
  .trim()
  .min(2, 'Name must be at least 2 characters.')
  .max(80, 'Name must be at most 80 characters.');

export const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Use 24-hour HH:MM format.');

export const dateSchema = z.iso.date('Use YYYY-MM-DD format.');

export const daysOfWeekSchema = z
  .array(z.number().int().min(0, 'Days are 0 (Sunday) to 6 (Saturday).').max(6, 'Days are 0 (Sunday) to 6 (Saturday).'))
  .min(1, 'Pick at least one day of the week.')
  .max(7)
  .transform((days) => [...new Set(days)].sort((a, b) => a - b));

export const floorSchema = z.coerce
  .number()
  .int('Floor must be a whole number.')
  .min(0, 'Floor cannot be negative.')
  .max(200, 'Floor is unrealistically high.');

export const frequencySchema = z.enum(['daily', 'weekly'], 'Frequency must be daily or weekly.');

export const checklistItemSchema = z.object({
  item: z.string().trim().min(1, 'Checklist item cannot be empty.').max(80, 'Checklist item is too long.'),
  done: z.boolean(),
});

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(72),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

// ---------------------------------------------------------------------------
// Rooms & schedules
// ---------------------------------------------------------------------------

export const createRoomSchema = z.object({
  name: z.string().trim().min(2, 'Room name must be at least 2 characters.').max(80, 'Room name is too long.'),
  floor: floorSchema,
});

export const patchRoomSchema = z
  .object({
    name: z.string().trim().min(2, 'Room name must be at least 2 characters.').max(80, 'Room name is too long.').optional(),
    floor: floorSchema.optional(),
    is_active: z.boolean().optional(),
    regenerate_qr: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.floor !== undefined ||
      value.is_active !== undefined ||
      value.regenerate_qr === true,
    'Provide at least one field to update.',
  );

const scheduleWindowFields = {
  window_start: timeSchema,
  window_end: timeSchema,
};

export const createScheduleSchema = z
  .object({
    assigned_to: uuidSchema,
    frequency: frequencySchema.default('daily'),
    days_of_week: daysOfWeekSchema.optional(),
    ...scheduleWindowFields,
  })
  .superRefine((value, ctx) => {
    if (value.window_start.slice(0, 5) >= value.window_end.slice(0, 5)) {
      ctx.addIssue({ code: 'custom', path: ['window_end'], message: 'Window end must be after window start.' });
    }
    if (value.frequency === 'weekly' && !value.days_of_week) {
      ctx.addIssue({ code: 'custom', path: ['days_of_week'], message: 'Weekly schedules need at least one day of the week.' });
    }
  });

export const patchScheduleSchema = z
  .object({
    assigned_to: uuidSchema.optional(),
    frequency: frequencySchema.optional(),
    days_of_week: daysOfWeekSchema.optional(),
    window_start: timeSchema.optional(),
    window_end: timeSchema.optional(),
    is_active: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), 'Provide at least one field to update.');

// ---------------------------------------------------------------------------
// Scans
// ---------------------------------------------------------------------------

export const scanInputSchema = z.object({
  scan_id: uuidSchema,
  qr_token: z.string().trim().min(8, 'QR code is not recognised.').max(128, 'QR code is not recognised.'),
  scanned_at: z.iso.datetime({ offset: true, error: 'scanned_at must be an ISO-8601 timestamp.' }),
  checklist: z.array(checklistItemSchema).max(20, 'Checklist can hold at most 20 items.').default([]),
});

export const syncScansSchema = z.object({
  scans: z.array(z.unknown()).min(1, 'Add at least one queued scan.').max(50, 'Sync at most 50 scans at a time.'),
});

export const scanIdParamsSchema = z.object({
  id: uuidSchema,
});

// ---------------------------------------------------------------------------
// Query parameters
// ---------------------------------------------------------------------------

const pageSchema = z.coerce.number().int().min(1).default(1);
const limitSchema = z.coerce.number().int().min(1).max(50).default(20);

export const paginationQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
});

export const listRoomsQuerySchema = z.object({
  include_inactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export const myScansQuerySchema = paginationQuerySchema;

export const adminScansQuerySchema = z.object({
  room_id: uuidSchema.optional(),
  staff_id: uuidSchema.optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  page: pageSchema,
  limit: limitSchema,
});

export const overdueQuerySchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  room_id: uuidSchema.optional(),
  staff_id: uuidSchema.optional(),
  only_overdue: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export const proofQuerySchema = z.object({
  room_id: uuidSchema.optional(),
  staff_id: uuidSchema.optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  format: z.enum(['pdf', 'csv']).default('pdf'),
});

export const idParamsSchema = z.object({
  id: uuidSchema,
});
