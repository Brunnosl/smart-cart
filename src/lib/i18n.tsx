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
    "app.welcome": "Bem-vindo à Lista Inteligente",
    "profile.title": "Meu perfil",
    "profile.desc": "Escolha como seu nome aparece no app.",
    "profile.first_name": "Nome",
    "profile.last_name": "Sobrenome",
    "profile.first_ph": "Ex.: Brunno",
    "profile.last_ph": "Ex.: Silva",
    "profile.save": "Salvar perfil",
    "profile.saved": "Perfil atualizado!",
    "profile.error": "Não foi possível salvar o perfil.",
    "profile.photo": "Foto do perfil",
    "profile.photo_add": "Adicionar foto",
    "profile.photo_change": "Trocar foto",
    "profile.photo_remove": "Remover foto",
    "profile.photo_saved": "Foto atualizada!",
    "profile.photo_error": "Não foi possível enviar a foto.",
    "profile.photo_type": "Use uma imagem JPG, PNG, WEBP ou GIF.",
    "profile.photo_size": "A imagem deve ter no máximo 5 MB.",
    "settings.signin": "Entrar / Criar conta",
    "settings.signout": "Sair",
    "mobile.list": "Minha lista",
    "mobile.navigation": "Navegação principal",
    "mobile.tagline": "Sua compra, mais inteligente.",
    "mobile.share": "Outros aplicativos",
    "settings.synced": "Sincronizado na nuvem",
    "settings.sync_pending": "Alterações aguardando sincronização",
    "settings.sync_conflict": "Outro dispositivo alterou seus dados. Escolha a versão que deve substituir a outra. Uma cópia das duas ficará salva neste navegador.",
    "settings.keep_local": "Manter este dispositivo",
    "settings.use_cloud": "Usar versão da nuvem",
    "settings.syncing": "Sincronizando…",
    "settings.sync_now": "Sincronizar agora",
    "auth.title": "Entrar na sua conta",
    "auth.subtitle": "Sincronize suas compras entre dispositivos.",
    "auth.email": "E-mail",
    "auth.name": "Seu nome",
    "auth.name_hint": "Como você quer aparecer no app.",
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

    "spaces.title": "Smart Spaces",
    "spaces.subtitle": "Listas compartilhadas em tempo real",
    "spaces.new": "Novo Space",
    "spaces.create": "Criar Space",
    "spaces.name": "Nome",
    "spaces.name_ph": "Casa, Família, Churrasco…",
    "spaces.desc": "Descrição (opcional)",
    "spaces.icon": "Ícone",
    "spaces.empty_title": "Você ainda não tem Spaces",
    "spaces.empty_sub": "Crie um Space para compartilhar listas de compras com quem você quiser.",
    "spaces.login_required": "Entre na sua conta para usar Smart Spaces.",
    "spaces.members": "Membros",
    "spaces.member_one": "{n} membro",
    "spaces.member_other": "{n} membros",
    "spaces.invite": "Convidar",
    "spaces.invite_link": "Link de convite",
    "spaces.invite_copy": "Copiar link",
    "spaces.invite_copied": "Link copiado!",
    "spaces.invite_generate": "Gerar novo link",
    "spaces.invite_hint": "Qualquer pessoa com este link entra no Space após fazer login.",
    "spaces.leave": "Sair do Space",
    "spaces.delete": "Excluir Space",
    "spaces.delete_confirm": "Excluir este Space? Todos os itens e membros serão removidos.",
    "spaces.leave_confirm": "Sair deste Space?",
    "spaces.role.owner": "Dono",
    "spaces.role.admin": "Admin",
    "spaces.role.member": "Membro",
    "spaces.added_by": "por {name}",
    "spaces.you": "Você",
    "spaces.header": "Spaces",
    "spaces.list_add_ph": "Adicionar item ao Space…",
    "spaces.list_empty": "Lista vazia — adicione o primeiro item.",
    "spaces.join_title": "Convite para um Space",
    "spaces.join_accept": "Entrar no Space",
    "spaces.join_expired": "Este convite expirou.",
    "spaces.join_invalid": "Convite inválido.",
    "spaces.join_login": "Faça login para aceitar o convite.",
    "spaces.joined": "Você entrou no Space!",
    "spaces.back": "← Meus Spaces",
    "spaces.remove_member": "Remover membro",
    "spaces.tab_list": "Lista",
    "spaces.tab_chat": "Chat",
    "spaces.chat_empty": "Sem mensagens. Diga um oi!",
    "spaces.chat_ph": "Escreva uma mensagem…",
    "spaces.chat_send": "Enviar",
    "spaces.chat_edited": "editado",
    "spaces.chat_deleted": "Mensagem apagada",
    "spaces.chat_edit": "Editar",
    "spaces.chat_delete": "Apagar",
    "spaces.chat_save": "Salvar",
    "spaces.chat_cancel": "Cancelar",
    "spaces.comments": "Comentários",
    "spaces.comments_add_ph": "Comentar neste item…",
    "spaces.comments_empty": "Sem comentários.",
    "spaces.comments_count_one": "{n} comentário",
    "spaces.comments_count_other": "{n} comentários",
    "spaces.market_on": "Entrar no Modo Mercado",
    "spaces.market_off": "Sair do Modo Mercado",
    "spaces.market_active_one": "{n} pessoa no mercado agora",
    "spaces.market_active_other": "{n} pessoas no mercado agora",
    "spaces.market_you": "Você está no mercado",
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
    "app.welcome": "Welcome to Smart List",
    "profile.title": "My profile",
    "profile.desc": "Choose how your name shows up in the app.",
    "profile.first_name": "First name",
    "profile.last_name": "Last name",
    "profile.first_ph": "e.g. Brunno",
    "profile.last_ph": "e.g. Silva",
    "profile.save": "Save profile",
    "profile.saved": "Profile updated!",
    "profile.error": "Could not save your profile.",
    "profile.photo": "Profile photo",
    "profile.photo_add": "Add photo",
    "profile.photo_change": "Change photo",
    "profile.photo_remove": "Remove photo",
    "profile.photo_saved": "Photo updated!",
    "profile.photo_error": "Could not upload the photo.",
    "profile.photo_type": "Use a JPG, PNG, WEBP or GIF image.",
    "profile.photo_size": "The image must be 5 MB or smaller.",
    "settings.signin": "Sign in / Sign up",
    "settings.signout": "Sign out",
    "mobile.list": "My list",
    "mobile.navigation": "Main navigation",
    "mobile.tagline": "A smarter way to shop.",
    "mobile.share": "Other apps",
    "settings.synced": "Synced to cloud",
    "settings.sync_pending": "Changes waiting to sync",
    "settings.sync_conflict": "Another device changed your data. Choose which version should replace the other. A copy of both will be saved in this browser.",
    "settings.keep_local": "Keep this device",
    "settings.use_cloud": "Use cloud version",
    "settings.syncing": "Syncing…",
    "settings.sync_now": "Sync now",
    "auth.title": "Sign in to your account",
    "auth.subtitle": "Sync your shopping across devices.",
    "auth.email": "Email",
    "auth.name": "Your name",
    "auth.name_hint": "How you'll appear in the app.",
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

    "spaces.title": "Smart Spaces",
    "spaces.subtitle": "Shared lists in real time",
    "spaces.new": "New Space",
    "spaces.create": "Create Space",
    "spaces.name": "Name",
    "spaces.name_ph": "Home, Family, BBQ…",
    "spaces.desc": "Description (optional)",
    "spaces.icon": "Icon",
    "spaces.empty_title": "You don't have any Spaces yet",
    "spaces.empty_sub": "Create a Space to share shopping lists with anyone.",
    "spaces.login_required": "Sign in to use Smart Spaces.",
    "spaces.members": "Members",
    "spaces.member_one": "{n} member",
    "spaces.member_other": "{n} members",
    "spaces.invite": "Invite",
    "spaces.invite_link": "Invite link",
    "spaces.invite_copy": "Copy link",
    "spaces.invite_copied": "Link copied!",
    "spaces.invite_generate": "Generate new link",
    "spaces.invite_hint": "Anyone with this link joins the Space after signing in.",
    "spaces.leave": "Leave Space",
    "spaces.delete": "Delete Space",
    "spaces.delete_confirm": "Delete this Space? All items and members will be removed.",
    "spaces.leave_confirm": "Leave this Space?",
    "spaces.role.owner": "Owner",
    "spaces.role.admin": "Admin",
    "spaces.role.member": "Member",
    "spaces.added_by": "by {name}",
    "spaces.you": "You",
    "spaces.header": "Spaces",
    "spaces.list_add_ph": "Add item to Space…",
    "spaces.list_empty": "Empty list — add the first item.",
    "spaces.join_title": "Invite to a Space",
    "spaces.join_accept": "Join Space",
    "spaces.join_expired": "This invite has expired.",
    "spaces.join_invalid": "Invalid invite.",
    "spaces.join_login": "Sign in to accept the invite.",
    "spaces.joined": "You joined the Space!",
    "spaces.back": "← My Spaces",
    "spaces.remove_member": "Remove member",
    "spaces.tab_list": "List",
    "spaces.tab_chat": "Chat",
    "spaces.chat_empty": "No messages yet. Say hi!",
    "spaces.chat_ph": "Write a message…",
    "spaces.chat_send": "Send",
    "spaces.chat_edited": "edited",
    "spaces.chat_deleted": "Message deleted",
    "spaces.chat_edit": "Edit",
    "spaces.chat_delete": "Delete",
    "spaces.chat_save": "Save",
    "spaces.chat_cancel": "Cancel",
    "spaces.comments": "Comments",
    "spaces.comments_add_ph": "Comment on this item…",
    "spaces.comments_empty": "No comments.",
    "spaces.comments_count_one": "{n} comment",
    "spaces.comments_count_other": "{n} comments",
    "spaces.market_on": "Enter Market Mode",
    "spaces.market_off": "Leave Market Mode",
    "spaces.market_active_one": "{n} person at the market now",
    "spaces.market_active_other": "{n} people at the market now",
    "spaces.market_you": "You are at the market",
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
    "app.welcome": "Bienvenido a Lista Inteligente",
    "profile.title": "Mi perfil",
    "profile.desc": "Elige cómo aparece tu nombre en la app.",
    "profile.first_name": "Nombre",
    "profile.last_name": "Apellido",
    "profile.first_ph": "Ej.: Brunno",
    "profile.last_ph": "Ej.: Silva",
    "profile.save": "Guardar perfil",
    "profile.saved": "¡Perfil actualizado!",
    "profile.error": "No se pudo guardar el perfil.",
    "profile.photo": "Foto de perfil",
    "profile.photo_add": "Añadir foto",
    "profile.photo_change": "Cambiar foto",
    "profile.photo_remove": "Quitar foto",
    "profile.photo_saved": "¡Foto actualizada!",
    "profile.photo_error": "No se pudo subir la foto.",
    "profile.photo_type": "Usa una imagen JPG, PNG, WEBP o GIF.",
    "profile.photo_size": "La imagen debe pesar máximo 5 MB.",
    "settings.signin": "Iniciar sesión / Crear cuenta",
    "settings.signout": "Cerrar sesión",
    "mobile.list": "Mi lista",
    "mobile.navigation": "Navegación principal",
    "mobile.tagline": "Tu compra, más inteligente.",
    "mobile.share": "Otras aplicaciones",
    "settings.synced": "Sincronizado en la nube",
    "settings.sync_pending": "Cambios pendientes de sincronización",
    "settings.sync_conflict": "Otro dispositivo cambió tus datos. Elige qué versión reemplazará a la otra. Se guardará una copia de ambas en este navegador.",
    "settings.keep_local": "Conservar este dispositivo",
    "settings.use_cloud": "Usar versión de la nube",
    "settings.syncing": "Sincronizando…",
    "settings.sync_now": "Sincronizar ahora",
    "auth.title": "Inicia sesión en tu cuenta",
    "auth.subtitle": "Sincroniza tus compras entre dispositivos.",
    "auth.email": "Correo",
    "auth.name": "Tu nombre",
    "auth.name_hint": "Cómo aparecerás en la app.",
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

    "spaces.title": "Smart Spaces",
    "spaces.subtitle": "Listas compartidas en tiempo real",
    "spaces.new": "Nuevo Space",
    "spaces.create": "Crear Space",
    "spaces.name": "Nombre",
    "spaces.name_ph": "Casa, Familia, Asado…",
    "spaces.desc": "Descripción (opcional)",
    "spaces.icon": "Ícono",
    "spaces.empty_title": "Aún no tienes Spaces",
    "spaces.empty_sub": "Crea un Space para compartir listas con quien quieras.",
    "spaces.login_required": "Inicia sesión para usar Smart Spaces.",
    "spaces.members": "Miembros",
    "spaces.member_one": "{n} miembro",
    "spaces.member_other": "{n} miembros",
    "spaces.invite": "Invitar",
    "spaces.invite_link": "Enlace de invitación",
    "spaces.invite_copy": "Copiar enlace",
    "spaces.invite_copied": "¡Enlace copiado!",
    "spaces.invite_generate": "Generar nuevo enlace",
    "spaces.invite_hint": "Cualquier persona con este enlace entra al Space tras iniciar sesión.",
    "spaces.leave": "Salir del Space",
    "spaces.delete": "Eliminar Space",
    "spaces.delete_confirm": "¿Eliminar este Space? Se borrarán todos los artículos y miembros.",
    "spaces.leave_confirm": "¿Salir de este Space?",
    "spaces.role.owner": "Dueño",
    "spaces.role.admin": "Admin",
    "spaces.role.member": "Miembro",
    "spaces.added_by": "por {name}",
    "spaces.you": "Tú",
    "spaces.header": "Spaces",
    "spaces.list_add_ph": "Añadir artículo al Space…",
    "spaces.list_empty": "Lista vacía — añade el primer artículo.",
    "spaces.join_title": "Invitación a un Space",
    "spaces.join_accept": "Unirse al Space",
    "spaces.join_expired": "Esta invitación caducó.",
    "spaces.join_invalid": "Invitación inválida.",
    "spaces.join_login": "Inicia sesión para aceptar la invitación.",
    "spaces.joined": "¡Entraste al Space!",
    "spaces.back": "← Mis Spaces",
    "spaces.remove_member": "Eliminar miembro",
    "spaces.tab_list": "Lista",
    "spaces.tab_chat": "Chat",
    "spaces.chat_empty": "Aún no hay mensajes. ¡Saluda!",
    "spaces.chat_ph": "Escribe un mensaje…",
    "spaces.chat_send": "Enviar",
    "spaces.chat_edited": "editado",
    "spaces.chat_deleted": "Mensaje eliminado",
    "spaces.chat_edit": "Editar",
    "spaces.chat_delete": "Eliminar",
    "spaces.chat_save": "Guardar",
    "spaces.chat_cancel": "Cancelar",
    "spaces.comments": "Comentarios",
    "spaces.comments_add_ph": "Comentar en este ítem…",
    "spaces.comments_empty": "Sin comentarios.",
    "spaces.comments_count_one": "{n} comentario",
    "spaces.comments_count_other": "{n} comentarios",
    "spaces.market_on": "Entrar en Modo Mercado",
    "spaces.market_off": "Salir del Modo Mercado",
    "spaces.market_active_one": "{n} persona en el mercado ahora",
    "spaces.market_active_other": "{n} personas en el mercado ahora",
    "spaces.market_you": "Estás en el mercado",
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
  } catch { /* Storage may be unavailable in private browsing. */ }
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
    try { localStorage.setItem(LANG_KEY, l); } catch { /* Storage may be unavailable in private browsing. */ }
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
