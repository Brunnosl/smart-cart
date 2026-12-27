import { createFileRoute } from "@tanstack/react-router";
import { RecipeCatalog } from "@/components/RecipeCatalog";

export const Route = createFileRoute("/receitas/")({ component: RecipeCatalog });
