import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Hush — private messenger" },
      { name: "description", content: "Private one-to-one chats hidden behind a working calculator or clock." },
      { property: "og:title", content: "Hush — private messenger" },
      { property: "og:description", content: "Private one-to-one chats hidden behind a working calculator or clock." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/lock" });
  },
});
