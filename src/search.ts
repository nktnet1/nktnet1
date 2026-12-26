import * as v from "valibot";
import { create, insert, search } from "zbsearch";
import type { Profile } from "./schemas.ts";

type SearchableRepository = Pick<
  Profile["repositories"][number],
  "name" | "language" | "description" | "topics" | "license"
>;

// Keep punctuation-sensitive language names distinct from C and F.
const searchText = (value: string) =>
  value.replace(/\bc\+\+/gi, "cplusplus").replace(/\b([cf])#/gi, "$1sharp");
const HitsSchema = v.object({
  hits: v.array(v.object({ document: v.object({ position: v.number() }) })),
});

export const createRepositorySearch = <Repository extends SearchableRepository>(
  repositories: Repository[],
) => {
  const index = create({
    schema: {
      position: "number",
      name: "string",
      language: "string",
      description: "string",
      topics: "string",
      license: "string",
    },
  });
  for (const [position, repo] of repositories.entries()) {
    // With the built-in index and no async plugins, ZBSearch runs synchronously.
    v.parse(
      v.string(),
      insert(index, {
        position,
        name: repo.name,
        language: searchText(repo.language ?? ""),
        description: searchText(repo.description ?? ""),
        topics: searchText(repo.topics.join(" ")),
        license: searchText(repo.license ?? ""),
      }),
    );
  }
  return (query: string, languages: readonly string[]) => {
    const term = searchText(query.trim());
    let matches = repositories;
    if (term && repositories.length > 0) {
      const options = {
        term,
        properties: [
          "name",
          "language",
          "description",
          "topics",
          "license",
        ] as ("name" | "language" | "description" | "topics" | "license")[],
        limit: repositories.length,
        boost: { name: 3, language: 2, description: 1, topics: 2, license: 1 },
      };
      const exact = v.parse(HitsSchema, search(index, options));
      const result =
        exact.hits.length === 0 && term.length >= 4
          ? v.parse(
              HitsSchema,
              search(index, {
                ...options,
                tolerance: term.length >= 6 ? 2 : 1,
              }),
            )
          : exact;
      matches = result.hits.map(
        ({ document }) => repositories[document.position],
      );
    }
    if (languages.length === 0) {
      return matches;
    }
    const selected = new Set(languages);
    return matches.filter(
      (repo) => repo.language !== null && selected.has(repo.language),
    );
  };
};
