// VoiceFollow v2 — Vendetta / Bunny / Revenge
// يضيف خيار "تابع VC" في قائمة الكليك اليمين (Long Press) على أي يوزر
// ويتابعه لأي VC يدخله تلقائياً

"use strict";

// ── Vendetta API ─────────────────────────────────────────
const { patcher, metro, plugin } = vendetta;
const { after } = patcher;
const { findByProps, findByName } = metro;
const { FluxDispatcher, React } = metro.common;

// ── State ─────────────────────────────────────────────────
let followedUserId = null;
const unpatches = [];

// ── Toast ─────────────────────────────────────────────────
function showToast(text) {
  try {
    const Toasts = findByProps("open", "close");
    Toasts?.open?.({ content: text, source: { uri: "" } });
  } catch {}
}

// ── انتقال للـ VC ──────────────────────────────────────────
function joinVoice(channelId, guildId) {
  try {
    const VoiceActions =
      findByProps("selectVoiceChannel") ||
      findByProps("joinChannel", "disconnect");

    if (VoiceActions?.selectVoiceChannel) {
      VoiceActions.selectVoiceChannel({
        channelId,
        guildId: guildId ?? undefined,
        video: false,
        stream: false,
      });
    } else if (VoiceActions?.joinChannel) {
      VoiceActions.joinChannel(channelId, null, null, guildId);
    }
  } catch (e) {
    console.error("[VoiceFollow] joinVoice error:", e);
  }
}

// ── VOICE_STATE_UPDATE listener ────────────────────────────
function onVoiceStateUpdate({ voiceStates }) {
  if (!followedUserId) return;

  // Discord بيرسل array من الحالات
  const states = Array.isArray(voiceStates) ? voiceStates : [voiceStates].filter(Boolean);

  for (const vs of states) {
    if (vs?.userId !== followedUserId) continue;

    const channelId = vs?.channelId;
    if (!channelId) {
      showToast("🔕 الشخص المتتبَع غادر الـ VC");
      return;
    }

    showToast("📡 ينتقل معك لـ VC جديد...");
    joinVoice(channelId, vs?.guildId);
    return;
  }
}

// ── Patch User Context Menu ────────────────────────────────
// هذا أثبت من patch البروفايل لأن قائمة السياق ما تتغير بين إصدارات Discord
function patchContextMenu() {
  // نحاول نلاقي قائمة الكليك اليمين على اليوزر
  const candidates = [
    () => findByName("NativeUserContextMenu", false),
    () => findByName("UserContextMenu", false),
    () => {
      const m = findByProps("openUserContextMenu");
      return m?.default || m?.UserContextMenu;
    },
  ];

  for (const getter of candidates) {
    try {
      const Component = getter();
      if (!Component || typeof Component !== "function") continue;

      // نلف الكومبوننت في wrapper
      const Parent = { comp: Component };

      const unpatch = after("comp", Parent, ([props], res) => {
        if (!res || !props?.user?.id) return res;

        const userId = props.user.id;
        const isFollowing = followedUserId === userId;

        // نضيف عنصر على قائمة الـ menu
        try {
          const MenuComponents = findByProps("MenuGroup", "MenuItem");
          if (!MenuComponents?.MenuItem) return res;

          const newItem = React.createElement(MenuComponents.MenuItem, {
            key: "voice-follow",
            label: isFollowing ? "🔕 إلغاء متابعة الـ VC" : "📡 تابع الـ VC",
            action: () => {
              if (followedUserId === userId) {
                followedUserId = null;
                showToast("✋ إلغاء المتابعة");
              } else {
                followedUserId = userId;
                showToast("📡 تتابع الشخص — سيروّحك VC معه");
              }
            },
          });

          // نحاول نحقن العنصر في الـ children
          if (res?.props?.children) {
            const children = Array.isArray(res.props.children)
              ? res.props.children
              : [res.props.children];
            res.props.children = [...children, newItem];
          }
        } catch {}

        return res;
      });

      // فك الـ patch بشكل صحيح بعدين
      unpatches.push(() => {
        try { unpatch(); } catch {}
      });

      console.log("[VoiceFollow] ✅ Patched context menu successfully");
      return true;
    } catch (e) {
      console.warn("[VoiceFollow] candidate failed:", e);
    }
  }

  console.warn("[VoiceFollow] ⚠️ Context menu patch failed — try long-press won't show button");
  return false;
}

// ── Plugin Entry ──────────────────────────────────────────
module.exports = {
  onLoad() {
    // 1. Subscribe to voice state changes
    try {
      FluxDispatcher.subscribe("VOICE_STATE_UPDATES", onVoiceStateUpdate);
      unpatches.push(() => FluxDispatcher.unsubscribe("VOICE_STATE_UPDATES", onVoiceStateUpdate));
      console.log("[VoiceFollow] Subscribed to VOICE_STATE_UPDATES");
    } catch (e) {
      console.error("[VoiceFollow] Flux error:", e);
    }

    // 2. Patch context menu
    patchContextMenu();

    showToast("📡 VoiceFollow محمّل — اضغط طويلاً على أي يوزر");
  },

  onUnload() {
    for (const u of unpatches) {
      try { u(); } catch {}
    }
    unpatches.length = 0;
    followedUserId = null;
  },
};
