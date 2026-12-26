import { NuqsAdapter } from "nuqs/adapters/react";
import { createRoot } from "react-dom/client";
import * as v from "valibot";
import { ProfileSchema } from "./schemas.ts";
import { App } from "./site.tsx";

export const mount = (target: HTMLElement, data: unknown) => {
  const profile = v.parse(ProfileSchema, data);
  const root = createRoot(target);
  root.render(
    <NuqsAdapter>
      <App profile={profile} />
    </NuqsAdapter>,
  );
  return root;
};
