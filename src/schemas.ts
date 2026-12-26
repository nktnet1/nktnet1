import * as v from "valibot";

export const LoginSchema = v.pipe(
  v.string(),
  v.regex(/^[a-z\d](?:[a-z\d-]{0,38})$/i, "Expected a GitHub login"),
);
export const RepositoryNameSchema = v.pipe(
  v.string(),
  v.regex(
    /^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/i,
    "Expected owner/repository",
  ),
  v.check(
    (name) => !name.endsWith("/.") && !name.endsWith("/.."),
    "Invalid repository name",
  ),
);
const CountSchema = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const PositiveCountSchema = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
export const HomepageSchema = v.pipe(
  v.string(),
  v.url(),
  v.regex(/^https?:\/\//i, "Expected an HTTP or HTTPS website"),
);
export const ConfigSchema = v.strictObject({
  username: LoginSchema,
  pagesUrl: v.optional(
    v.pipe(
      HomepageSchema,
      v.regex(/^[^\s<>\p{Cc}]+$/u, "Expected a Markdown-safe website URL"),
    ),
  ),
  excludeRepositories: v.optional(v.array(RepositoryNameSchema), []),
  excludeOwners: v.optional(v.array(LoginSchema), []),
  minimumStars: v.optional(CountSchema, 0),
  includeRepositories: v.optional(v.array(RepositoryNameSchema), []),
  secondaryRepositories: v.optional(v.array(RepositoryNameSchema), []),
  documentationRepositories: v.optional(v.array(RepositoryNameSchema), []),
  deprioritizedRepositories: v.optional(v.array(RepositoryNameSchema), []),
  minimumMergedPRs: v.optional(PositiveCountSchema, 1),
  trackActivity: v.optional(v.boolean(), false),
  sortBy: v.optional(
    v.picklist(["weighted", "stars", "contributions", "name"]),
    "weighted",
  ),
  showDescriptions: v.optional(v.boolean(), false),
  showStars: v.optional(v.boolean(), true),
  showLanguage: v.optional(v.boolean(), false),
  cacheTtlSeconds: v.optional(CountSchema, 21600),
  languageOverrides: v.optional(
    v.record(
      RepositoryNameSchema,
      v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(100)),
    ),
    {},
  ),
  maxPRLinks: v.optional(v.pipe(CountSchema, v.maxValue(100)), 0),
});
export type Config = v.InferOutput<typeof ConfigSchema>;

export const PathSchema = v.pipe(
  v.string(),
  v.nonEmpty(),
  v.check((path) => !path.includes("\0"), "Invalid path"),
);
export const OptionsSchema = v.pipe(
  v.strictObject({
    config: PathSchema,
    readme: PathSchema,
    write: v.boolean(),
    refresh: v.optional(v.boolean(), false),
    offline: v.optional(v.boolean(), false),
    allowEmpty: v.optional(v.boolean(), false),
  }),
  v.check(
    (options) => !(options.offline && options.refresh),
    "--offline and --refresh cannot be combined",
  ),
);
export const EnvSchema = v.object({
  GH_TOKEN: v.optional(v.pipe(v.string(), v.trim(), v.nonEmpty())),
  GITHUB_TOKEN: v.optional(v.pipe(v.string(), v.trim(), v.nonEmpty())),
});
export const CachedPullRequestSchema = v.object({
  repository_url: RepositoryNameSchema,
  number: PositiveCountSchema,
});
export const PullRequestSchema = v.object({
  repository_url: v.pipe(
    v.string(),
    v.startsWith("https://api.github.com/repos/"),
    v.transform((url) => url.slice("https://api.github.com/repos/".length)),
    RepositoryNameSchema,
  ),
  number: PositiveCountSchema,
});
export const SearchSchema = v.object({
  total_count: CountSchema,
  incomplete_results: v.boolean(),
  items: v.array(PullRequestSchema),
});
export type PullRequest = v.InferOutput<typeof PullRequestSchema>;
const TopicsSchema = v.array(v.pipe(v.string(), v.nonEmpty()));
const LicenseSchema = v.object({
  name: v.pipe(v.string(), v.nonEmpty()),
  spdx_id: v.nullable(v.string()),
});
const TimestampSchema = v.pipe(v.string(), v.isoTimestamp());

export const RepositorySchema = v.object({
  full_name: RepositoryNameSchema,
  private: v.boolean(),
  visibility: v.picklist(["public", "private", "internal"]),
  description: v.nullable(v.string()),
  stargazers_count: CountSchema,
  language: v.nullable(v.string()),
  topics: v.optional(TopicsSchema, []),
  license: v.optional(v.nullable(LicenseSchema)),
  homepage: v.optional(v.nullable(v.string())),
  forks_count: v.optional(CountSchema),
  archived: v.optional(v.boolean()),
  pushed_at: v.optional(v.nullable(TimestampSchema)),
});
export type Repository = v.InferOutput<typeof RepositorySchema>;

const RepositoryDetailsFields = {
  stars: CountSchema,
  language: v.nullable(v.string()),
  description: v.optional(v.nullable(v.string()), null),
  topics: v.optional(TopicsSchema, []),
  license: v.optional(v.pipe(v.string(), v.nonEmpty())),
  homepage: v.optional(HomepageSchema),
  forks: v.optional(CountSchema),
  archived: v.optional(v.boolean()),
  pushedAt: v.optional(TimestampSchema),
};

export const ActivitySchema = v.array(
  v.strictObject({
    name: RepositoryNameSchema,
    issues: v.array(PositiveCountSchema),
    discussions: v.array(PositiveCountSchema),
    // Optional for snapshots generated before activity metadata was retained.
    metadata: v.optional(v.strictObject(RepositoryDetailsFields)),
  }),
);
export type Activity = v.InferOutput<typeof ActivitySchema>;

export const DiscussionSearchSchema = v.object({
  errors: v.optional(v.array(v.unknown()), []),
  data: v.optional(
    v.nullable(
      v.object({
        search: v.object({
          discussionCount: CountSchema,
          pageInfo: v.object({
            hasNextPage: v.boolean(),
            endCursor: v.nullable(v.string()),
          }),
          nodes: v.array(
            v.object({
              number: PositiveCountSchema,
              repository: v.object({
                nameWithOwner: RepositoryNameSchema,
                visibility: v.picklist(["PUBLIC", "PRIVATE", "INTERNAL"]),
              }),
            }),
          ),
        }),
      }),
    ),
  ),
});

export const ProfileSchema = v.strictObject({
  username: LoginSchema,
  activity: v.optional(ActivitySchema),
  repositories: v.array(
    v.strictObject({
      name: RepositoryNameSchema,
      mergedPRs: PositiveCountSchema,
      ...RepositoryDetailsFields,
    }),
  ),
});
export type Profile = v.InferOutput<typeof ProfileSchema>;
