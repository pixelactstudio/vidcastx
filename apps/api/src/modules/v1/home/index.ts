import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { ErrorResponse, HomeResponse } from "./model";
import { homeOf } from "./service";

/** The dashboard's home page in one request, limited to what the caller may see and change. */
export const homeController = new Elysia({ prefix: "/home", name: "home-controller" })
  .use(accessControl)
  .guard({ principal: true })
  .get(
    "/",
    async function getHome({ principal }) {
      return homeOf(principal);
    },
    {
      detail: operation("Organization", "Get what needs attention", {
        description:
          "What waits for the caller (failed videos, unchecked captions, pending reviews, open abuse reports), what is being processed and which live streams are on: a count and the first 5 of each. Members get their own videos only, and reviews and reports are for owners, admins and API keys.",
      }),
      response: { 200: HomeResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  );
