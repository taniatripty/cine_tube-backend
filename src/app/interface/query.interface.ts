import { z } from "zod";
import { MediaStatus } from "../../generated/prisma/enums";

const optionalNonNegativeInteger = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().int().nonnegative().optional(),
);

const optionalRating = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.coerce.number().min(0).max(5).optional(),
);

const optionalBoolean = z.preprocess(
  (value) => {
    if (value === "true") return true;
    if (value === "false") return false;
    return value;
  },
  z.boolean().optional(),
);

const searchTerm = z.string().trim().min(1).optional();

export const mediaQueryValidation = z
  .object({
    search: searchTerm,
    searchTerm,
    title: searchTerm,
    genre: searchTerm,
    director: searchTerm,
    cast: searchTerm,
    platform: searchTerm,
    "genres.name": searchTerm,
    "credits.person.name": searchTerm,
    "mediaAvailabilities.Platform.name": searchTerm,
    isPremium: optionalBoolean,
    releaseYear: optionalNonNegativeInteger,
    releaseYearFrom: optionalNonNegativeInteger,
    releaseYearTo: optionalNonNegativeInteger,
    averageRating: optionalRating,
    minRating: optionalRating,
    maxRating: optionalRating,
    status: z.enum(MediaStatus).optional(),
    minPopularity: optionalNonNegativeInteger,
    maxPopularity: optionalNonNegativeInteger,
    sort: z
      .enum(["highest-rated", "most-reviewed", "latest-releases"])
      .optional(),
    page: z.preprocess(
      (value) => (value === "" || value === undefined ? 1 : value),
      z.coerce.number().int().positive(),
    ),
    limit: z.preprocess(
      (value) => (value === "" || value === undefined ? 20 : value),
      z.coerce.number().int().positive().max(100),
    ),
  })
  .superRefine((query, context) => {
    const ranges: Array<[number | undefined, number | undefined, string]> = [
      [query.releaseYearFrom, query.releaseYearTo, "releaseYearTo"],
      [query.minRating, query.maxRating, "maxRating"],
      [query.minPopularity, query.maxPopularity, "maxPopularity"],
    ];

    for (const [minimum, maximum, path] of ranges) {
      if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
        context.addIssue({
          code: "custom",
          message: `${path} must be greater than or equal to its minimum value`,
          path: [path],
        });
      }
    }
  });

export type TMediaQuery = z.infer<typeof mediaQueryValidation>;