import { createFileRoute, Link } from "@tanstack/react-router";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/auth/confirm")({
  component: Confirmation,
  head: () => ({ meta: [{ title: "Confirmação — Lista Inteligente" }, { name: "robots", content: "noindex,nofollow" }] }),
});

function Confirmation() {
  const { t } = useT();
  const { confirmationVerified, confirmationError } = useAuth();
  return <div className="min-h-screen flex items-center justify-center bg-background px-4 py-8">
    <div className="w-full max-w-sm rounded-2xl bg-card p-6 card-shadow">
      <h1 className="text-xl font-bold">{t("auth.confirm_title")}</h1>
      {confirmationError
        ? <p role="alert" className="mt-3 text-sm text-destructive">{t("auth.confirm_error")}</p>
        : <p role="status" className="mt-3 text-sm text-muted-foreground">{t(confirmationVerified ? "auth.confirm_success" : "auth.confirm_desc")}</p>}
      <Link to="/login" className="mt-5 inline-block text-primary underline">{t("auth.back_login")}</Link>
    </div>
  </div>;
}
