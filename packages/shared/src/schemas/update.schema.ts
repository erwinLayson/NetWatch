import { z } from "zod";
import {
  ANDROID_APPLICATION_ID,
  ANDROID_UPDATE_PLATFORM,
} from "../constants/update.constants.js";

export interface ReleaseSchemaOptions {
  allowInsecureUrls?: boolean;
}

function createAndroidAppReleaseFieldsSchema(
  options: ReleaseSchemaOptions = {},
) {
  const allowInsecure = options.allowInsecureUrls === true;
  const urlPattern = allowInsecure ? /^https?:\/\//i : /^https:\/\//i;

  return z
    .object({
      versionName: z.string().trim().min(1).max(64),
      versionCode: z.number().int().min(1).max(2_100_000_000),
      minSupportedVersionCode: z.number().int().min(1).max(2_100_000_000),
      platform: z.literal(ANDROID_UPDATE_PLATFORM),
      applicationId: z
        .string()
        .trim()
        .regex(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_-]*)+$/i)
        .max(255)
        .refine((value) => value === ANDROID_APPLICATION_ID, {
          message: `Release applicationId must remain ${ANDROID_APPLICATION_ID}`,
        }),
      mandatory: z.boolean(),
      releaseNotes: z.string().max(8000),
      apkUrl: z
        .string()
        .url()
        .max(2048)
        .refine((value) => urlPattern.test(value), {
          message: allowInsecure
            ? "APK URL must use http or https"
            : "APK URL must use HTTPS",
        }),
      apkSha256: z.string().regex(/^[a-fA-F0-9]{64}$/),
      publishedAt: z.string().datetime(),
    })
    .strict();
}

const signatureSchema = z
  .string()
  .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)
  .min(64);

function addVersionCodeValidation<
  T extends {
    minSupportedVersionCode: number;
    versionCode: number;
  },
>(schema: z.ZodType<T>) {
  return schema.superRefine((release, ctx) => {
    if (release.minSupportedVersionCode > release.versionCode) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minSupportedVersionCode"],
        message: "minSupportedVersionCode cannot exceed versionCode",
      });
    }
  });
}

export function createAndroidAppReleaseSchema(
  options: ReleaseSchemaOptions = {},
) {
  const fields = createAndroidAppReleaseFieldsSchema(options);

  return addVersionCodeValidation(
    fields
      .extend({
        signature: signatureSchema,
      })
      .strict(),
  );
}

export function createUnsignedAndroidAppReleaseSchema(
  options: ReleaseSchemaOptions = {},
) {
  return addVersionCodeValidation(createAndroidAppReleaseFieldsSchema(options));
}

export const androidAppReleaseSchema = createAndroidAppReleaseSchema();

export function parseAndroidAppRelease(
  input: unknown,
  options: ReleaseSchemaOptions = {},
) {
  return createAndroidAppReleaseSchema(options).safeParse(input);
}

export function parseUnsignedAndroidAppRelease(
  input: unknown,
  options: ReleaseSchemaOptions = {},
) {
  return createUnsignedAndroidAppReleaseSchema(options).safeParse(input);
}
