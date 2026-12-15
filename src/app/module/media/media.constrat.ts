import { Prisma } from "../../../generated/prisma/client";

export const mediaSearchableFields = [
  "id",
  "title",
  "synopsis",
  "genres.name",
  "credits.person.name",
  "mediaAvailabilities.Platform.name",
];

export const mediaFilterableFields = [
  "id",
  "type",
  "releaseDate",
  "releaseYear",
  "runtime",
  "isPremium",
  "averageRating",
  "ratingCount",
  "reviewCount",
  "reactionCount",
  "status",
  "createdAt",
  "updatedAt",
  "isDeleted",
  "genres.name",
  "credits.person.name",
  "mediaAvailabilities.Platform.name",
];

export const mediaIncludeConfig = {
  genres: true,
  seasons: {
    include: {
      episodes: true,
    },
  },
  credits: {
    include: {
      person: true,
    },
  },
  
  mediaAccess: {
    include: {
      user: true,
    },
  },
  mediaAvailabilities: {
    include: {
      Platform: true,
    },
  },
  reviews: {
    where: {
      status: "APPROVED",
    },
    include: {
      tags: true,
      reviewLikes: true,
      reports: true,
      comments: {
        include: {
          commentLikes: true,
          replies: {
            include: {
              commentLikes: true,
              _count: {
                select: {
                  commentLikes: true,
                },
              },
            },
          },
          reports: true,
          _count: {
            select: {
              commentLikes: true,
              replies: true,
            },
          },
        },
      },
      _count: {
        select: {
          reviewLikes: true,
          comments: true,
        },
      },
    },
  },
} satisfies Prisma.MediaInclude;