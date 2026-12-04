import { type InferSchemaType, type Model, model, models, Schema } from 'mongoose';

/**
 * Pictures of the site (not of a clan): its logo (header, empty states, PDFs, share cards, and the
 * favicon and app icons drawn from it) and the picture of the mascots together (the call to join on
 * the welcome page).
 */
export const SITE_IMAGE_SLOTS = ['logo', 'group'] as const;
export type SiteImageSlot = (typeof SITE_IMAGE_SLOTS)[number];

/** Longest name of the site, and of its short form (app icon label, about 12 characters fit). */
export const MAX_SITE_NAME = 40;
export const MAX_SITE_SHORT_NAME = 20;

/** Id of the only document: one identity per installation. */
export const SITE_IDENTITY_ID = 'site';

const siteImageRefSchema = new Schema(
  {
    key: { type: String, required: true },
    /** Size of the largest variant, in pixels. */
    width: { type: Number, required: true },
    height: { type: Number, required: true },
  },
  { _id: false },
);

/**
 * Identity of the site: its name and pictures, set by the administrators (`/admin/site`). Its
 * address comes from `APP_URL` (installation), the clans from the `Clans` registry.
 */
const siteIdentitySchema = new Schema(
  {
    _id: { type: String, default: SITE_IDENTITY_ID },
    /** Name of the site: header, titles of the pages, emails, PDFs, API documentation. */
    name: { type: String, required: true, maxlength: MAX_SITE_NAME },
    /** Under the app icon of an installed site. */
    shortName: { type: String, required: true, maxlength: MAX_SITE_SHORT_NAME },
    /**
     * Texts rewritten by the administrators, by language then key (`SITE_TEXT_KEYS`): they replace
     * the neutral ones of the translation files. Missing on identities saved before (migration).
     */
    texts: { type: Schema.Types.Mixed },
    /** Pictures by slot (`ClanImages` store, key random and new with every picture). */
    images: {
      type: new Schema(
        {
          logo: { type: siteImageRefSchema, default: null },
          group: { type: siteImageRefSchema, default: null },
        } satisfies Record<SiteImageSlot, unknown>,
        { _id: false },
      ),
      default: () => ({}),
    },
  },
  { collection: 'SiteIdentity', timestamps: true, versionKey: false },
);

export type SiteIdentity = InferSchemaType<typeof siteIdentitySchema>;
export type SiteImageRef = InferSchemaType<typeof siteImageRefSchema>;

export const SiteIdentityModel: Model<SiteIdentity> =
  (models.SiteIdentity as Model<SiteIdentity>) ?? model<SiteIdentity>('SiteIdentity', siteIdentitySchema);
