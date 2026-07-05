import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "pt" | "en" | "es";

const LANG_KEY = "lista-inteligente-lang";

export const LANGUAGES: { code: Lang; label: string; flag: string }[] = [
  { code: "pt", label: "Português", flag: "🇧🇷" },
  { code: "en", label: "English", flag: "🇺🇸" },
  { code: "es", label: "Español", flag: "🇪🇸" },
];

type Dict = Record<string, string>;

const dictionaries: Record<Lang, Dict> = {
  pt: {
    "app.title": "Lista Inteligente",
    "app.subtitle": "Compras com controle",
    "app.loading": "Preparando sua lista…",
    "app.market_mode": "🛒 Modo Mercado",

    "header.theme.light": "Modo claro",
    "header.theme.dark": "Modo escuro",
    "header.budget": "Definir orçamento",
    "header.share": "Compartilhar lista",
    "header.history": "Histórico",
    "header.language": "Idioma",
    "header.settings": "Configurações",

    "app.tagline": "Compras com controle",

    "settings.title": "Configurações",
    "settings.language": "Idioma do app",
    "settings.language.desc": "Selecione o idioma da interface",
    "settings.theme": "Aparência",
    "settings.theme.desc": "Alterne entre claro e escuro",
    "settings.about": "Sobre",
    "settings.version": "Versão",
    "settings.account": "Conta e sincronização",
    "settings.account.desc": "Acesse sua conta para sincronizar listas, histórico e idioma entre dispositivos.",
    "settings.signin": "Entrar / Criar conta",
    "settings.signout": "Sair",
    "settings.synced": "Sincronizado na nuvem",
    "settings.syncing": "Sincronizando…",
    "settings.sync_now": "Sincronizar agora",
    "auth.title": "Entrar na sua conta",
    "auth.subtitle": "Sincronize suas compras entre dispositivos.",
    "auth.email": "E-mail",
    "auth.password": "Senha",
    "auth.signin": "Entrar",
    "auth.signup": "Criar conta",
    "auth.google": "Continuar com Google",
    "auth.toggle_signup": "Não tem conta? Criar uma",
    "auth.toggle_signin": "Já tem conta? Entrar",
    "auth.back": "← Voltar",
    "auth.error": "Não foi possível continuar. Verifique e tente novamente.",
    "auth.success_signup": "Conta criada! Você já está logado.",
    "auth.check_email": "Conta criada! Confirme seu e-mail para continuar.",
    "auth.password_hint": "Use uma senha forte com pelo menos 8 caracteres.",
    "auth.err.invalid_credentials": "E-mail ou senha incorretos.",
    "auth.err.user_exists": "Este e-mail já está cadastrado. Faça login.",
    "auth.err.weak_password": "Senha muito fraca. Use uma senha mais forte.",
    "auth.err.invalid_email": "E-mail inválido.",
    "auth.loading": "Aguarde…",

    "nf.title": "Página não encontrada",
    "nf.desc": "A página que você procura não existe ou foi movida.",
    "nf.home": "Voltar ao início",
    "nav.back_home": "Voltar para o início",
    "section.add": "Adicionar item",
    "section.items": "Itens da lista",
    "history.summary": "Resumo dos gastos",
    "history.lists": "Compras anteriores",
    "add.submit": "Adicionar à lista",
    "card.check": "Marcar como comprado",
    "card.uncheck": "Desmarcar item",
    "card.qty_minus": "Diminuir quantidade",
    "card.qty_plus": "Aumentar quantidade",
    "card.edit": "Editar item",
    "card.delete": "Remover item",

    "budget.label": "Orçamento:",
    "budget.placeholder": "R$ 0,00",
    "budget.ok": "OK",
    "budget.over": "Passou do orçamento 😬",
    "budget.almost": "Tá chegando no limite 👀",
    "budget.warn": "Atenção ao orçamento",
    "budget.percent": "{p}% do orçamento",

    "total.label": "TOTAL",

    "add.placeholder": "Adicionar item...",
    "add.category": "Categoria",

    "mode.go_market": "Ir para o mercado 🛒",
    "mode.back_prelist": "← Voltar à pré-lista",
    "mode.finish": "Finalizar ✓",
    "mode.market_hint": "📝 Preencha preço e quantidade. Marque ✔ ao pegar o item.",

    "suggestions.title": "Você esqueceu? 👀",

    "market.ask": "Em qual supermercado você está?",
    "market.optional": "(opcional)",
    "market.placeholder": "Ex: Carrefour, Pão de Açúcar…",
    "market.remove": "Remover",

    "items.count_one": "{n} item",
    "items.count_other": "{n} itens",
    "items.checked": "{n} marcados",
    "items.empty_market_title": "Nenhum item na lista",
    "items.empty_market_sub": "Volte e adicione itens primeiro",

    "empty.title": "Comece sua pré-lista",
    "empty.desc": "Planeje tudo que precisa antes de ir ao mercado.",
    "empty.step1.title": "Adicione itens",
    "empty.step1.desc": "Digite o nome no campo acima e toque em +.",
    "empty.step2.title": "Reordene à vontade",
    "empty.step2.desc": "Arraste pelo ícone ⋮⋮ para organizar a ordem da compra.",
    "empty.step3.title": "Vá para o mercado",
    "empty.step3.desc": "Ative o Modo Mercado para preencher preços e quantidades.",

    "card.cancel": "Cancelar",
    "card.save": "Salvar",

    "share.title": "Compartilhar lista",
    "share.subtitle": "Edite o texto antes de enviar",
    "share.copy": "Copiar",
    "share.whatsapp": "WhatsApp",
    "share.copied": "Lista copiada!",
    "share.copy_fail": "Não foi possível copiar",
    "share.list_title": "🛒 *Lista de Compras*",
    "share.total": "💰 *Total: R$ {v}*",
    "share.footer": "_Feito com Lista Inteligente_",
    "share.empty": "Lista vazia",

    "offline.msg": "Você está offline. Sua lista continua salva e funcional — alterações ficam no aparelho.",

    "history.title": "Histórico",
    "history.avg": "Média por compra",
    "history.total_spent": "Total gasto",
    "history.count_one": "{n} compra registrada",
    "history.count_other": "{n} compras registradas",
    "history.empty_title": "Nenhuma compra finalizada ainda",
    "history.empty_sub": "Finalize uma compra no Modo Mercado",
    "history.delete": "Excluir",
    "history.price.title": "📊 Histórico de preços",
    "history.price.avg": "Média",
    "history.price.min": "Menor",
    "history.price.max": "Maior",
    "history.price.up": "📈 O preço subiu 😬",
    "history.price.down": "📉 O preço caiu! 💰",
    "history.price.none": "Sem dados de preço anteriores",

    "insight.expensive": "Acima do normal (+{p}%) 👀",
    "insight.cheap": "Bom preço! ({p}%) 💰",
    "insight.normal": "Preço dentro da média",

    "cat.frutas": "Frutas",
    "cat.carnes": "Carnes",
    "cat.laticínios": "Laticínios",
    "cat.padaria": "Padaria",
    "cat.limpeza": "Limpeza",
    "cat.bebidas": "Bebidas",
    "cat.grãos": "Grãos",
    "cat.higiene": "Higiene",
    "cat.outros": "Outros",
  },
  en: {
    "app.title": "Smart List",
    "app.subtitle": "Shop with control",
    "app.loading": "Preparing your list…",
    "app.market_mode": "🛒 Market Mode",

    "header.theme.light": "Light mode",
    "header.theme.dark": "Dark mode",
    "header.budget": "Set budget",
    "header.share": "Share list",
    "header.history": "History",
    "header.language": "Language",
    "header.settings": "Settings",

    "app.tagline": "Shop with control",

    "settings.title": "Settings",
    "settings.language": "App language",
    "settings.language.desc": "Choose the interface language",
    "settings.theme": "Appearance",
    "settings.theme.desc": "Toggle between light and dark",
    "settings.about": "About",
    "settings.version": "Version",
    "settings.account": "Account & sync",
    "settings.account.desc": "Sign in to sync your lists, history and language across devices.",
    "settings.signin": "Sign in / Sign up",
    "settings.signout": "Sign out",
    "settings.synced": "Synced to cloud",
    "settings.syncing": "Syncing…",
    "settings.sync_now": "Sync now",
    "auth.title": "Sign in to your account",
    "auth.subtitle": "Sync your shopping across devices.",
    "auth.email": "Email",
    "auth.password": "Password",
    "auth.signin": "Sign in",
    "auth.signup": "Create account",
    "auth.google": "Continue with Google",
    "auth.toggle_signup": "No account? Create one",
    "auth.toggle_signin": "Have an account? Sign in",
    "auth.back": "← Back",
    "auth.error": "Couldn't continue. Please check and try again.",
    "auth.success_signup": "Account created! You're signed in.",
    "auth.check_email": "Account created! Please confirm your email to continue.",
    "auth.password_hint": "Use a strong password with at least 8 characters.",
    "auth.err.invalid_credentials": "Incorrect email or password.",
    "auth.err.user_exists": "This email is already registered. Please sign in.",
    "auth.err.weak_password": "Password too weak. Please choose a stronger one.",
    "auth.err.invalid_email": "Invalid email address.",
    "auth.loading": "Please wait…",

    "nf.title": "Page not found",
    "nf.desc": "The page you're looking for doesn't exist or has been moved.",
    "nf.home": "Go home",
    "nav.back_home": "Back to home",
    "section.add": "Add item",
    "section.items": "List items",
    "history.summary": "Spending summary",
    "history.lists": "Previous shopping trips",
    "add.submit": "Add to list",
    "card.check": "Mark as purchased",
    "card.uncheck": "Uncheck item",
    "card.qty_minus": "Decrease quantity",
    "card.qty_plus": "Increase quantity",
    "card.edit": "Edit item",
    "card.delete": "Remove item",

    "budget.label": "Budget:",
    "budget.placeholder": "$ 0.00",
    "budget.ok": "OK",
    "budget.over": "Over budget 😬",
    "budget.almost": "Getting close to the limit 👀",
    "budget.warn": "Watch your budget",
    "budget.percent": "{p}% of budget",

    "total.label": "TOTAL",

    "add.placeholder": "Add item...",
    "add.category": "Category",

    "mode.go_market": "Go to the store 🛒",
    "mode.back_prelist": "← Back to pre-list",
    "mode.finish": "Finish ✓",
    "mode.market_hint": "📝 Fill in price and quantity. Check ✔ when you grab the item.",

    "suggestions.title": "Did you forget? 👀",

    "market.ask": "Which store are you at?",
    "market.optional": "(optional)",
    "market.placeholder": "e.g. Walmart, Target…",
    "market.remove": "Remove",

    "items.count_one": "{n} item",
    "items.count_other": "{n} items",
    "items.checked": "{n} checked",
    "items.empty_market_title": "No items in the list",
    "items.empty_market_sub": "Go back and add items first",

    "empty.title": "Start your pre-list",
    "empty.desc": "Plan everything you need before going to the store.",
    "empty.step1.title": "Add items",
    "empty.step1.desc": "Type the name in the field above and tap +.",
    "empty.step2.title": "Reorder freely",
    "empty.step2.desc": "Drag by the ⋮⋮ icon to organize the shopping order.",
    "empty.step3.title": "Go to the store",
    "empty.step3.desc": "Enable Market Mode to fill in prices and quantities.",

    "card.cancel": "Cancel",
    "card.save": "Save",

    "share.title": "Share list",
    "share.subtitle": "Edit the text before sending",
    "share.copy": "Copy",
    "share.whatsapp": "WhatsApp",
    "share.copied": "List copied!",
    "share.copy_fail": "Couldn't copy",
    "share.list_title": "🛒 *Shopping List*",
    "share.total": "💰 *Total: $ {v}*",
    "share.footer": "_Made with Smart List_",
    "share.empty": "Empty list",

    "offline.msg": "You're offline. Your list is still saved and functional — changes stay on your device.",

    "history.title": "History",
    "history.avg": "Average per shop",
    "history.total_spent": "Total spent",
    "history.count_one": "{n} shop recorded",
    "history.count_other": "{n} shops recorded",
    "history.empty_title": "No completed shops yet",
    "history.empty_sub": "Finish a shop in Market Mode",
    "history.delete": "Delete",
    "history.price.title": "📊 Price history",
    "history.price.avg": "Avg",
    "history.price.min": "Lowest",
    "history.price.max": "Highest",
    "history.price.up": "📈 Price went up 😬",
    "history.price.down": "📉 Price dropped! 💰",
    "history.price.none": "No previous price data",

    "insight.expensive": "Above average (+{p}%) 👀",
    "insight.cheap": "Good price! ({p}%) 💰",
    "insight.normal": "Price within average",

    "cat.frutas": "Fruits",
    "cat.carnes": "Meat",
    "cat.laticínios": "Dairy",
    "cat.padaria": "Bakery",
    "cat.limpeza": "Cleaning",
    "cat.bebidas": "Drinks",
    "cat.grãos": "Grains",
    "cat.higiene": "Hygiene",
    "cat.outros": "Other",
  },
  es: {
    "app.title": "Lista Inteligente",
    "app.subtitle": "Compras con control",
    "app.loading": "Preparando tu lista…",
    "app.market_mode": "🛒 Modo Mercado",

    "header.theme.light": "Modo claro",
    "header.theme.dark": "Modo oscuro",
    "header.budget": "Definir presupuesto",
    "header.share": "Compartir lista",
    "header.history": "Historial",
    "header.language": "Idioma",
    "header.settings": "Ajustes",

    "app.tagline": "Compras con control",

    "settings.title": "Ajustes",
    "settings.language": "Idioma de la app",
    "settings.language.desc": "Elige el idioma de la interfaz",
    "settings.theme": "Apariencia",
    "settings.theme.desc": "Alterna entre claro y oscuro",
    "settings.about": "Acerca de",
    "settings.version": "Versión",
    "settings.account": "Cuenta y sincronización",
    "settings.account.desc": "Inicia sesión para sincronizar tus listas, historial e idioma entre dispositivos.",
    "settings.signin": "Iniciar sesión / Crear cuenta",
    "settings.signout": "Cerrar sesión",
    "settings.synced": "Sincronizado en la nube",
    "settings.syncing": "Sincronizando…",
    "settings.sync_now": "Sincronizar ahora",
    "auth.title": "Inicia sesión en tu cuenta",
    "auth.subtitle": "Sincroniza tus compras entre dispositivos.",
    "auth.email": "Correo",
    "auth.password": "Contraseña",
    "auth.signin": "Entrar",
    "auth.signup": "Crear cuenta",
    "auth.google": "Continuar con Google",
    "auth.toggle_signup": "¿No tienes cuenta? Crear una",
    "auth.toggle_signin": "¿Ya tienes cuenta? Entrar",
    "auth.back": "← Volver",
    "auth.error": "No fue posible continuar. Verifica e inténtalo de nuevo.",
    "auth.success_signup": "¡Cuenta creada! Ya iniciaste sesión.",
    "auth.check_email": "¡Cuenta creada! Confirma tu correo para continuar.",
    "auth.password_hint": "Usa una contraseña fuerte de al menos 8 caracteres.",
    "auth.err.invalid_credentials": "Correo o contraseña incorrectos.",
    "auth.err.user_exists": "Este correo ya está registrado. Inicia sesión.",
    "auth.err.weak_password": "Contraseña muy débil. Elige una más fuerte.",
    "auth.err.invalid_email": "Correo no válido.",
    "auth.loading": "Espera…",

    "nf.title": "Página no encontrada",
    "nf.desc": "La página que buscas no existe o fue movida.",
    "nf.home": "Volver al inicio",
    "nav.back_home": "Volver al inicio",
    "section.add": "Añadir artículo",
    "section.items": "Artículos de la lista",
    "history.summary": "Resumen de gastos",
    "history.lists": "Compras anteriores",
    "add.submit": "Añadir a la lista",
    "card.check": "Marcar como comprado",
    "card.uncheck": "Desmarcar artículo",
    "card.qty_minus": "Disminuir cantidad",
    "card.qty_plus": "Aumentar cantidad",
    "card.edit": "Editar artículo",
    "card.delete": "Eliminar artículo",

    "budget.label": "Presupuesto:",
    "budget.placeholder": "$ 0,00",
    "budget.ok": "OK",
    "budget.over": "Pasaste el presupuesto 😬",
    "budget.almost": "Te acercas al límite 👀",
    "budget.warn": "Cuidado con el presupuesto",
    "budget.percent": "{p}% del presupuesto",

    "total.label": "TOTAL",

    "add.placeholder": "Añadir artículo...",
    "add.category": "Categoría",

    "mode.go_market": "Ir al mercado 🛒",
    "mode.back_prelist": "← Volver a la pre-lista",
    "mode.finish": "Finalizar ✓",
    "mode.market_hint": "📝 Completa precio y cantidad. Marca ✔ al tomar el artículo.",

    "suggestions.title": "¿Lo olvidaste? 👀",

    "market.ask": "¿En qué supermercado estás?",
    "market.optional": "(opcional)",
    "market.placeholder": "Ej: Mercadona, Carrefour…",
    "market.remove": "Quitar",

    "items.count_one": "{n} artículo",
    "items.count_other": "{n} artículos",
    "items.checked": "{n} marcados",
    "items.empty_market_title": "Sin artículos en la lista",
    "items.empty_market_sub": "Vuelve y añade artículos primero",

    "empty.title": "Comienza tu pre-lista",
    "empty.desc": "Planifica todo lo que necesitas antes de ir al mercado.",
    "empty.step1.title": "Añade artículos",
    "empty.step1.desc": "Escribe el nombre arriba y toca +.",
    "empty.step2.title": "Reordena libremente",
    "empty.step2.desc": "Arrastra por el ícono ⋮⋮ para organizar el orden.",
    "empty.step3.title": "Ve al mercado",
    "empty.step3.desc": "Activa el Modo Mercado para completar precios y cantidades.",

    "card.cancel": "Cancelar",
    "card.save": "Guardar",

    "share.title": "Compartir lista",
    "share.subtitle": "Edita el texto antes de enviar",
    "share.copy": "Copiar",
    "share.whatsapp": "WhatsApp",
    "share.copied": "¡Lista copiada!",
    "share.copy_fail": "No se pudo copiar",
    "share.list_title": "🛒 *Lista de Compras*",
    "share.total": "💰 *Total: $ {v}*",
    "share.footer": "_Hecho con Lista Inteligente_",
    "share.empty": "Lista vacía",

    "offline.msg": "Estás sin conexión. Tu lista sigue guardada y funcional — los cambios quedan en el dispositivo.",

    "history.title": "Historial",
    "history.avg": "Promedio por compra",
    "history.total_spent": "Total gastado",
    "history.count_one": "{n} compra registrada",
    "history.count_other": "{n} compras registradas",
    "history.empty_title": "Aún no hay compras finalizadas",
    "history.empty_sub": "Finaliza una compra en el Modo Mercado",
    "history.delete": "Eliminar",
    "history.price.title": "📊 Historial de precios",
    "history.price.avg": "Promedio",
    "history.price.min": "Mínimo",
    "history.price.max": "Máximo",
    "history.price.up": "📈 El precio subió 😬",
    "history.price.down": "📉 ¡El precio bajó! 💰",
    "history.price.none": "Sin datos de precios anteriores",

    "insight.expensive": "Sobre lo normal (+{p}%) 👀",
    "insight.cheap": "¡Buen precio! ({p}%) 💰",
    "insight.normal": "Precio dentro del promedio",

    "cat.frutas": "Frutas",
    "cat.carnes": "Carnes",
    "cat.laticínios": "Lácteos",
    "cat.padaria": "Panadería",
    "cat.limpeza": "Limpieza",
    "cat.bebidas": "Bebidas",
    "cat.grãos": "Granos",
    "cat.higiene": "Higiene",
    "cat.outros": "Otros",
  },
};

interface I18nContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function detectInitialLang(): Lang {
  if (typeof window === "undefined") return "pt";
  try {
    const saved = localStorage.getItem(LANG_KEY) as Lang | null;
    if (saved && dictionaries[saved]) return saved;
  } catch {}
  const nav = (typeof navigator !== "undefined" ? navigator.language : "pt").toLowerCase();
  if (nav.startsWith("en")) return "en";
  if (nav.startsWith("es")) return "es";
  return "pt";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("pt");

  useEffect(() => {
    const detected = detectInitialLang();
    setLangState(detected);
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang === "pt" ? "pt-BR" : lang;
    }
  }, [lang]);

  // Sync language across tabs / windows / PWA instances
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === LANG_KEY && e.newValue && e.newValue !== lang && dictionaries[e.newValue as Lang]) {
        setLangState(e.newValue as Lang);
      }
    };
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<Lang>).detail;
      if (detail && detail !== lang && dictionaries[detail]) setLangState(detail);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("lang-change", onCustom as EventListener);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("lang-change", onCustom as EventListener);
    };
  }, [lang]);

  const setLang = (l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(LANG_KEY, l); } catch {}
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("lang-change", { detail: l }));
    }
  };

  const t = (key: string, vars?: Record<string, string | number>) => {
    const dict = dictionaries[lang] || dictionaries.pt;
    let str = dict[key] ?? dictionaries.pt[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
      }
    }
    return str;
  };

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useT() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    // Fallback for SSR/before mount
    return {
      lang: "pt" as Lang,
      setLang: () => {},
      t: (key: string, vars?: Record<string, string | number>) => {
        let str = dictionaries.pt[key] ?? key;
        if (vars) for (const [k, v] of Object.entries(vars)) {
          str = str.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
        }
        return str;
      },
    };
  }
  return ctx;
}

export function getCategoryLabel(id: string | undefined, t: (k: string) => string): string {
  return t(`cat.${id || "outros"}`);
}

export function getDateLocale(lang: Lang): string {
  return lang === "pt" ? "pt-BR" : lang === "es" ? "es-ES" : "en-US";
}
