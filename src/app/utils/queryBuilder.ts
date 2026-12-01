import type { Prisma } from "../../generated/prisma/client";
import type { TMediaQuery } from "../interface/query.interface";

type TMediaFindOptions = Pick<
  Prisma.MediaFindManyArgs,
  "where" | "orderBy" | "skip" | "take"
>;

const filterByGenreName = (name: string): Prisma.MediaWhereInput => ({
  genres: {
    some: {
      isDeleted: false,
      name: { contains: name, mode: "insensitive" },
    },
  },
});

const filterByCreditPersonName = (name: string): Prisma.MediaWhereInput => ({
  credits: {
    some: {
      person: {
        isDeleted: false,
        name: { contains: name, mode: "insensitive" },
      },
    },
  },
});

const filterByPlatformName = (name: string): Prisma.MediaWhereInput => ({
  mediaAvailabilities: {
    some: {
      Platform: {
        name: { contains: name, mode: "insensitive" },
      },
    },
  },
});

export const buildMediaQuery = (query: TMediaQuery): TMediaFindOptions => {
  const filters: Prisma.MediaWhereInput[] = [];
  const searchTerm = query.searchTerm ?? query.search;

  if (searchTerm) {
    const searchVariants = [
      ...new Set([searchTerm, searchTerm.replace(/\s+/g, "")]),
    ];

    filters.push({
      OR: searchVariants.flatMap((term) => [
        { title: { contains: term, mode: "insensitive" } },
        filterByGenreName(term),
        filterByCreditPersonName(term),
        filterByPlatformName(term),
      ]),
    });
  }

  if (query.title) {
    filters.push({
      title: { contains: query.title, mode: "insensitive" },
    });
  }

  for (const genreName of [query.genre, query["genres.name"]]) {
    if (genreName) {
      filters.push(filterByGenreName(genreName));
    }
  }

  if (query.director) {
    filters.push({
      credits: {
        some: {
          role: "DIRECTOR",
          person: {
            isDeleted: false,
            name: { contains: query.director, mode: "insensitive" },
          },
        },
      },
    });
  }

  if (query.cast) {
    filters.push({
      credits: {
        some: {
          role: "ACTOR",
          person: {
            isDeleted: false,
            name: { contains: query.cast, mode: "insensitive" },
          },
        },
      },
    });
  }

  if (query["credits.person.name"]) {
    filters.push(filterByCreditPersonName(query["credits.person.name"]));
  }

  for (const platformName of [
    query.platform,
    query["mediaAvailabilities.Platform.name"],
  ]) {
    if (platformName) {
      filters.push(filterByPlatformName(platformName));
    }
  }

  if (query.isPremium !== undefined) {
    filters.push({ isPremium: query.isPremium });
  }

  if (query.releaseYear !== undefined) {
    filters.push({ releaseYear: query.releaseYear });
  }

  if (query.releaseYearFrom !== undefined || query.releaseYearTo !== undefined) {
    filters.push({
      releaseYear: {
        ...(query.releaseYearFrom !== undefined
          ? { gte: query.releaseYearFrom }
          : {}),
        ...(query.releaseYearTo !== undefined
          ? { lte: query.releaseYearTo }
          : {}),
      },
    });
  }

  if (query.averageRating !== undefined) {
    filters.push({ averageRating: query.averageRating });
  }

  if (query.minRating !== undefined || query.maxRating !== undefined) {
    filters.push({
      averageRating: {
        ...(query.minRating !== undefined ? { gte: query.minRating } : {}),
        ...(query.maxRating !== undefined ? { lte: query.maxRating } : {}),
      },
    });
  }

  if (query.status !== undefined) {
    filters.push({ status: query.status });
  }

  if (query.minPopularity !== undefined || query.maxPopularity !== undefined) {
    filters.push({
      reactionCount: {
        ...(query.minPopularity !== undefined
          ? { gte: query.minPopularity }
          : {}),
        ...(query.maxPopularity !== undefined
          ? { lte: query.maxPopularity }
          : {}),
      },
    });
  }

  let orderBy: Prisma.MediaOrderByWithRelationInput[];
  switch (query.sort) {
    case "highest-rated":
      orderBy = [{ averageRating: "desc" }, { createdAt: "desc" }];
      break;
    case "most-reviewed":
      orderBy = [{ reviewCount: "desc" }, { averageRating: "desc" }];
      break;
    case "latest-releases":
      orderBy = [{ releaseDate: "desc" }, { createdAt: "desc" }];
      break;
    default:
      orderBy = [{ averageRating: "desc" }, { createdAt: "desc" }];
  }

  return {
    where: {
      isDeleted: false,
      status: "PUBLISHED",
      ...(filters.length ? { AND: filters } : {}),
    },
    orderBy,
    skip: (query.page - 1) * query.limit,
    take: query.limit,
  };
};