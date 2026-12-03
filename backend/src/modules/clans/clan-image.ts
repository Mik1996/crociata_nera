import { randomBytes } from 'node:crypto';
import { type InferSchemaType, model, models, type Model, Schema } from 'mongoose';
import sharp from 'sharp';
import { ApiError, throwException } from '@/lib/http/api-error';
import { MessageKey } from '@/lib/http/message-key';
import type { ClanImageSlot } from './clan.model';

/** Largest picture accepted in an upload (the frontend shrinks pictures well below it). */
export const MAX_CLAN_IMAGE_BYTES = 10 * 1024 * 1024;
/** Largest picture accepted, in pixels (protects the server from decompression bombs). */
const MAX_IMAGE_PIXELS = 50_000_000;
const ACCEPTED_FORMATS = new Set(['png', 'webp']);

export const CLAN_IMAGE_CONTENT_TYPE = 'image/webp';

/**
 * What a picture must be, by kind. Both need a transparent background: they stand on the scenes
 * of the site. The crest is a badge of any shape (the crowned helmets are taller than wide), the
 * mascot a 2:3 portrait.
 */
const KINDS = {
  crest: {
    /** Longest side of each variant. */
    variants: ['128', '256', '512'],
    fit: (side: number) => ({ width: side, height: side, fit: 'inside' as const }),
    /** Shortest longest side, in pixels. */
    minSide: 256,
    ratio: null,
  },
  mascot: {
    /** Width of each variant (2:3). */
    variants: ['360', '640', '1024'],
    fit: (width: number) => ({ width, height: Math.round(width * 1.5), fit: 'inside' as const }),
    minSide: 640,
    ratio: 2 / 3,
  },
} as const;

/** Variants of a slot's picture: sizes in pixels, as text (`GET /clan-images/{key}/{variant}`). */
export function clanImageVariants(slot: ClanImageSlot): readonly string[] {
  return KINDS[kindOf(slot)].variants;
}

function kindOf(slot: ClanImageSlot): keyof typeof KINDS {
  return slot === 'crest' ? 'crest' : 'mascot';
}

export interface ProcessedClanImage {
  /** Size of the largest variant. */
  width: number;
  height: number;
  variants: { variant: string; data: Buffer; width: number; height: number }[];
}

/**
 * Re-encodes a picture of a clan as WebP in the sizes of its kind, after checking it: PNG or WebP
 * (JPEG has no transparency), a transparent background, the shape of the slot (2:3 for the mascot)
 * and a size that stays sharp on large screens. The upload is never stored as is.
 */
export async function processClanImage(slot: ClanImageSlot, input: Buffer): Promise<ProcessedClanImage> {
  const kind = KINDS[kindOf(slot)];
  const source = () => sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' });
  try {
    const { format, width = 0, height = 0, hasAlpha } = await source().metadata();
    if (!format || !ACCEPTED_FORMATS.has(format)) imageError(MessageKey.IMAGE_IS_NOT_VALID);
    if (!hasAlpha) imageError(MessageKey.CLAN_IMAGE_NEEDS_TRANSPARENCY);
    if (kind.ratio && Math.abs(width / height - kind.ratio) > 0.03) imageError(MessageKey.CLAN_IMAGE_WRONG_SHAPE);
    const side = kind.ratio ? width : Math.max(width, height);
    if (side < kind.minSide) imageError(MessageKey.CLAN_IMAGE_TOO_SMALL, { min: kind.minSide });

    const variants = await Promise.all(
      kind.variants.map(async (variant) => {
        const { data, info } = await source()
          .resize({ ...kind.fit(Number(variant)), withoutEnlargement: true })
          .webp({ quality: 85, alphaQuality: 90, effort: 5 })
          .toBuffer({ resolveWithObject: true });
        return { variant, data, width: info.width, height: info.height };
      }),
    );
    const largest = variants.at(-1)!;
    return { width: largest.width, height: largest.height, variants };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return imageError(MessageKey.IMAGE_IS_NOT_VALID);
  }
}

function imageError(key: MessageKey, params?: Record<string, number>): never {
  return throwException(400, [{ key, field: 'image', ...(params ? { params } : {}) }]);
}

/** A new random key for a picture (URL-safe): a new picture never reuses a cached URL. */
export function newClanImageKey(): string {
  return randomBytes(18).toString('base64url');
}

/**
 * Pictures of the clans, one document per variant, in MongoDB with the rest of the data (same
 * backups). A clan with every picture weighs about 1 MB.
 */
const clanImageSchema = new Schema(
  {
    key: { type: String, required: true },
    variant: { type: String, required: true },
    contentType: { type: String, required: true },
    data: { type: Buffer, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
  },
  { collection: 'ClanImages', timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
clanImageSchema.index({ key: 1, variant: 1 }, { unique: true });

type ClanImage = InferSchemaType<typeof clanImageSchema>;

export const ClanImageModel: Model<ClanImage> =
  (models.ClanImage as Model<ClanImage>) ?? model<ClanImage>('ClanImage', clanImageSchema);

/** Saves the variants of a picture under its key. */
export async function saveClanImage(key: string, image: ProcessedClanImage): Promise<void> {
  await ClanImageModel.insertMany(image.variants.map((v) => ({ key, contentType: CLAN_IMAGE_CONTENT_TYPE, ...v })));
}

/** A variant of a picture; `null` when there is none. */
export async function readClanImage(key: string, variant: string): Promise<{ data: Buffer; contentType: string } | null> {
  // Not lean: a hydrated document gives the data as a Node Buffer.
  const image = await ClanImageModel.findOne({ key, variant }).select('data contentType');
  return image && { data: image.data, contentType: image.contentType };
}

/** Deletes every variant of a picture. */
export async function removeClanImage(key: string): Promise<void> {
  await ClanImageModel.deleteMany({ key });
}
