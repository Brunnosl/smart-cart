import { createFileRoute } from "@tanstack/react-router";
import { RecipeCatalog } from "@/components/RecipeCatalog";

export const Route = createFileRoute("/receitas/favoritas")({
  component: () => <RecipeCatalog favoritesOnly />,
});
