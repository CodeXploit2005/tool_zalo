"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityEntry,
  JobStatus,
  LoginStatus,
  MeResponse,
  MultiScanStatus,
  NavSection,
  RealtimeStatus,
  SystemSettings,
  ZaloAccount,
  ZaloFriend,
  ZaloGroup,
  ZaloMember,
} from "@/types/zalo";
import { apiFetch } from "@/lib/api";
import { ToastProvider, useToast } from "@/components/ui/Toast";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { OverviewView } from "@/components/views/OverviewView";
import { AccountsView } from "@/components/views/AccountsView";
import { GroupsView } from "@/components/views/GroupsView";
import { FriendsView } from "@/components/views/FriendsView";
import { MembersView } from "@/components/views/MembersView";
import { MessagingView } from "@/components/views/MessagingView";
import { LogsView } from "@/components/views/LogsView";
import { SettingsView } from "@/components/views/SettingsView";

const DEFAULT_SETTINGS: SystemSettings = {
  maskSensitive: true,
  mergeAllAccounts: false,
  defaultInviteBatch: 3,
  defaultInviteDelay: 5,
  defaultSendDelay: 8,
  defaultJoinDelay: 5,
  defaultRepeatCount: 1,
  defaultMaxTargets: 0,
  defaultChatDepth: 0,
};

function DashboardShell() {
  const { toast } = useToast();

  const [section, setSection] = useState<NavSection>("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);

  const [me, setMe] = useState<MeResponse | null>(null);
  const [accounts, setAccounts] = useState<ZaloAccount[]>([]);
  const [checkingAccounts, setCheckingAccounts] = useState(false);
  const [loadingMe, setLoadingMe] = useState(false);

  const [groups, setGroups] = useState<ZaloGroup[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [selectedGroups, setSelectedGroups] = useState<Set<string>>(new Set());

  const [friends, setFriends] = useState<ZaloFriend[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [selectedFriends, setSelectedFriends] = useState<Set<string>>(new Set());

  const memberRequest = useRef(0);
  const [members, setMembers] = useState<ZaloMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [selectedMembers, setSelectedMembers] = useState<Set<string>>(new Set());
  const [scanGrid, setScanGrid] = useState("");
  const [scanMeta, setScanMeta] = useState<{
    groupName: string;
    totalMember: number;
    isHidden: boolean;
    scannedFromChat: number;
    warnings?: string[];
    notices?: string[];
    chatMessages?: number;
    chatPages?: number;
    scannedFromReactions?: number;
  } | null>(null);

  const [multiScan, setMultiScan] = useState<MultiScanStatus>({ running: false, members: [] });
  const [realtime, setRealtime] = useState<RealtimeStatus>({ active: false, count: 0, error: null, members: [] });
  const [job, setJob] = useState<JobStatus>({ running: false, logs: [] });

  const [msgMode, setMsgMode] = useState<"send" | "invite" | "addfriend">("send");
  const [sendType, setSendType] = useState<"group" | "friend" | "user">("group");
  const [selectedSendTargets, setSelectedSendTargets] = useState<Set<string>>(new Set());
  const [inviteTargetGrid, setInviteTargetGrid] = useState("");
  const [inviteIdsText, setInviteIdsText] = useState("");
  const [createIdsText, setCreateIdsText] = useState("");

  const [activities, setActivities] = useState<ActivityEntry[]>([]);
  const [webBridge, setWebBridge] = useState<{ pairingCode: string; expiresAt: string } | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [loginStatus, setLoginStatus] = useState<LoginStatus>({
    status: "idle",
    qrDataUrl: null,
    uid: null,
    error: null,
  });

  const qrTimer = useRef<NodeJS.Timeout | null>(null);
  const jobTimer = useRef<NodeJS.Timeout | null>(null);
  const multiTimer = useRef<NodeJS.Timeout | null>(null);
  const loggedSyncResults = useRef(new Set<string>());
  const [syncPhoneState, setSyncPhoneState] = useState<{ running: boolean; message: string; completedAt?: string; status?: string }>({ running: false, message: "" });

  const addActivity = useCallback((title: string, detail: string, status: ActivityEntry["status"] = "info") => {
    const time = new Date().toLocaleTimeString("vi-VN", { hour12: false });
    setActivities((prev) => [{ id: `${Date.now()}-${Math.random()}`, time, title, detail, status }, ...prev.slice(0, 49)]);
  }, []);

  // Responsive auto-collapse on smaller viewports
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1024) setSidebarCollapsed(true);
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Theme & Settings init
  useEffect(() => {
    const saved = (localStorage.getItem("zalo_saas_theme") as "dark" | "light") || "dark";
    setTheme(saved);
    document.documentElement.classList.toggle("dark", saved === "dark");
    try {
      const raw = localStorage.getItem("zalo_saas_settings");
      if (raw) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
    } catch { /* ignore */ }
  }, []);

  const updateSettings = (patch: Partial<SystemSettings>) => {
    const mergeChanged = patch.mergeAllAccounts !== undefined && patch.mergeAllAccounts !== settings.mergeAllAccounts;
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try { localStorage.setItem("zalo_saas_settings", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    if (mergeChanged && me?.loggedIn) {
      toast(
        patch.mergeAllAccounts ? "Đã bật gộp dữ liệu tất cả tài khoản — đang đồng bộ..." : "Đã tắt gộp tài khoản — chỉ hiển thị tài khoản hiện tại",
        "info"
      );
      loadGroups(patch.mergeAllAccounts);
      loadFriends(patch.mergeAllAccounts);
    }
  };

  const resetSettings = () => {
    const wasMerged = settings.mergeAllAccounts;
    setSettings(DEFAULT_SETTINGS);
    try { localStorage.setItem("zalo_saas_settings", JSON.stringify(DEFAULT_SETTINGS)); } catch { /* ignore */ }
    toast("Đã khôi phục thông số mặc định", "info");
    if (wasMerged && me?.loggedIn) {
      loadGroups(false);
      loadFriends(false);
    }
  };

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("zalo_saas_theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
  };

  const loadGroups = useCallback(async (mergeOverride?: boolean) => {
    const mergeAll = mergeOverride ?? settings.mergeAllAccounts;
    setLoadingGroups(true);
    try {
      const d = await apiFetch<{ groups: ZaloGroup[] }>(mergeAll ? "/api/groups?all=1" : "/api/groups");
      const local = await apiFetch<{ groups: ZaloGroup[] }>("/api/activity/groups");
      const merged = new Map((local.groups || []).map((g) => [g.grid, g]));
      for (const group of d.groups || []) merged.set(group.grid, { ...merged.get(group.grid), ...group });
      setGroups([...merged.values()]);
      addActivity("Đồng bộ nhóm", `Đã tải ${d.groups?.length || 0} nhóm từ Zalo${mergeAll ? " (gộp tất cả TK)" : ""}`, "success");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setLoadingGroups(false);
    }
  }, [addActivity, settings.mergeAllAccounts, toast]);

  const loadFriends = useCallback(async (mergeOverride?: boolean) => {
    const mergeAll = mergeOverride ?? settings.mergeAllAccounts;
    setLoadingFriends(true);
    try {
      const d = await apiFetch<{ friends: ZaloFriend[] }>(mergeAll ? "/api/friends?all=1" : "/api/friends");
      setFriends(d.friends || []);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setLoadingFriends(false);
    }
  }, [settings.mergeAllAccounts, toast]);

  const syncRealtime = useCallback(async () => {
    const request = memberRequest.current;
    try {
      const s = await apiFetch<RealtimeStatus>("/api/listen/status");
      if (request === memberRequest.current) setRealtime(s);
    } catch {
      /* ignore */
    }
  }, []);

  const loadMe = useCallback(async () => {
    setLoadingMe(true);
    try {
      const d = await apiFetch<MeResponse>("/api/me");
      setMe(d);
      if (d.accounts) setAccounts(d.accounts);
      const local = await apiFetch<{ groups: ZaloGroup[] }>("/api/activity/groups");
      if (local.groups?.length) {
        setGroups(local.groups);
        setScanGrid((previous) => previous || local.groups[0].grid);
      }
      if (d.loggedIn) {
        syncRealtime();
        await loadGroups();
        await loadFriends();
      }
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setLoadingMe(false);
    }
  }, [loadGroups, loadFriends, syncRealtime, toast]);

  const clearAccountData = () => {
    memberRequest.current++;
    setMe(null);
    setRealtime({ active: false, count: 0, error: null, members: [] });
    setWebBridge(null);
    setGroups([]);
    setFriends([]);
    setMembers([]);
    setSelectedGroups(new Set());
    setSelectedFriends(new Set());
    setSelectedMembers(new Set());
    setSelectedSendTargets(new Set());
    setScanMeta(null);
    setScanGrid("");
    setSyncPhoneState({ running: false, message: "" });
  };

  const handleSwitchAccount = async (uid: string) => {
    try {
      await apiFetch("/api/accounts/switch", { method: "POST", body: JSON.stringify({ uid }) });
      clearAccountData();
      toast(`Đã chuyển sang tài khoản ${uid}`, "success");
      addActivity("Chuyển tài khoản", `Đang sử dụng UID ${uid}`, "info");
      loadMe();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const handleCheckAllAccounts = async () => {
    setCheckingAccounts(true);
    try {
      const res = await apiFetch<{ activeUid: string | null; accounts: ZaloAccount[] }>("/api/accounts/check", {
        method: "POST",
      });
      setAccounts(res.accounts || []);
      const live = (res.accounts || []).filter((a) => a.live).length;
      toast(`Đã kiểm tra ${res.accounts?.length || 0} tài khoản (${live} Live)`, "success");
      addActivity("Kiểm tra tài khoản", `${live}/${res.accounts?.length || 0} tài khoản hoạt động`, "info");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setCheckingAccounts(false);
    }
  };

  const handleLogout = async (uid?: string) => {
    try {
      const res = await apiFetch<{ activeUid: string | null; accounts: ZaloAccount[] }>("/api/logout", {
        method: "POST",
        body: JSON.stringify({ uid }),
      });
      setAccounts(res.accounts || []);
      clearAccountData();
      toast("Đã đăng xuất tài khoản", "info");
      addActivity("Đăng xuất", `Đã đăng xuất ${uid || "tài khoản hiện tại"}`, "info");
      loadMe();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  useEffect(() => {
    loadMe();
    return () => {
      if (qrTimer.current) clearInterval(qrTimer.current);
      if (jobTimer.current) clearInterval(jobTimer.current);
      if (multiTimer.current) clearInterval(multiTimer.current);
    };
  }, [loadMe]);

  const handleOpenQr = async () => {
    setQrModalOpen(true);
    setLoginStatus({ status: "waiting_qr", qrDataUrl: null, uid: null, error: null });
    try {
      await apiFetch("/api/login", { method: "POST" });
      if (qrTimer.current) clearInterval(qrTimer.current);
      qrTimer.current = setInterval(async () => {
        try {
          const s = await apiFetch<LoginStatus>("/api/login/status");
          setLoginStatus(s);
          if (s.status === "ok") {
            if (qrTimer.current) clearInterval(qrTimer.current);
            setGroups([]);
            setFriends([]);
            setMembers([]);
            setSelectedGroups(new Set());
            setSelectedFriends(new Set());
            setSelectedMembers(new Set());
            setSelectedSendTargets(new Set());
            setScanMeta(null);
            setScanGrid("");
            toast("Đăng nhập thành công! Đang đồng bộ toàn bộ nhóm & bạn bè...", "success");
            addActivity("Đăng nhập QR", `Đã kết nối tài khoản UID ${s.uid}`, "success");
            setTimeout(() => {
              setQrModalOpen(false);
              loadMe();
            }, 700);
          } else if (s.status === "error") {
            if (qrTimer.current) clearInterval(qrTimer.current);
            toast(s.error || "Đăng nhập thất bại", "error");
          }
        } catch {
          /* ignore */
        }
      }, 1000);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const handleScanGroup = async (
    grid: string,
    opts: { detail: boolean; chat: boolean; pages: number; cached?: boolean } = { detail: true, chat: true, pages: settings.defaultChatDepth }
  ) => {
    const request = ++memberRequest.current;
    setScanGrid(grid);
    if (!opts.cached) setSection("members");
    setLoadingMembers(true);
    try {
      const selectedGroup = groups.find((g) => g.grid === grid);
      const useSaved = opts.cached || (selectedGroup?.hasImportedReactions && !me?.loggedIn);
      const ownerUid = selectedGroup?.ownerUid;
      const accParam = ownerUid ? `&accountUid=${encodeURIComponent(ownerUid)}` : "";
      const d = await apiFetch<{
        groupName: string;
        totalMember: number;
        isHidden: boolean;
        scannedFromChat: number;
        warnings?: string[];
        notices?: string[];
        chatMessages?: number;
        chatPages?: number;
        scannedFromReactions?: number;
        members: ZaloMember[];
      }>(`/api/members?grid=${encodeURIComponent(grid)}&detail=${opts.detail ? 1 : 0}&chat=${opts.chat ? 1 : 0}&pages=${opts.pages}&cached=${useSaved ? 1 : 0}${accParam}`);
      if (request !== memberRequest.current) return;
      setMembers(d.members || []);
      if (!opts.cached) setSelectedMembers(new Set((d.members || []).map((m) => m.uid)));
      setScanMeta({
        groupName: d.groupName,
        totalMember: d.totalMember,
        isHidden: d.isHidden,
        scannedFromChat: d.scannedFromChat,
        warnings: d.warnings,
        notices: d.notices,
        chatMessages: d.chatMessages,
        chatPages: d.chatPages,
        scannedFromReactions: d.scannedFromReactions,
      });
      if (!opts.cached) {
        toast(`Đã ${useSaved ? "nạp" : "quét"} ${d.members?.length || 0} thành viên từ ${d.groupName}`, "success");
        addActivity("Quét thành viên", `${d.groupName}: ${d.members?.length || 0}/${d.totalMember} thành viên`, "success");
      }
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleLoadProfiles = async () => {
    setLoadingMembers(true);
    try {
      const result = await apiFetch<{ members?: ZaloMember[]; resolved: number; attempted: number; errors: string[] }>("/api/members/profiles", { method: "POST", body: JSON.stringify({ grid: scanGrid, accountUid: groups.find(g => g.grid === scanGrid)?.ownerUid || me?.uid }) });
      if (result.members) setMembers(result.members);
      toast(`Đã nhận tên/ảnh cho ${result.resolved}/${result.attempted} UID.${result.resolved < result.attempted ? " Các UID còn lại chưa được Zalo trả hồ sơ." : ""}`, result.resolved ? "success" : "warning");
    } catch (error) { toast((error as Error).message, "error"); }
    finally { setLoadingMembers(false); }
  };

  const handleConnectWeb = async () => {
    try { setWebBridge(await apiFetch<{ pairingCode: string; expiresAt: string }>("/api/web-activity/pair", { method: "POST", body: "{}" })); }
    catch (error) { toast((error as Error).message, "error"); }
  };

  const handleImportWebReactions = async (records: string) => {
    try {
      const group = groups.find((g) => g.grid === scanGrid);
      const result = await apiFetch<{ members: ZaloMember[]; importedReactorUids: number; groupName: string; totalMember: number; scannedFromChat: number; scannedFromReactions: number; notices?: string[] }>("/api/members/import-web-reactions", {
        method: "POST", body: JSON.stringify({ records, accountUid: me?.uid, grid: scanGrid, groupName: group?.name, totalMember: group?.total }),
      });
      setMembers(result.members);
      setScanMeta({ ...result, isHidden: group?.isHidden || false });
      setGroups((previous) => previous.map((g) => g.grid === scanGrid ? { ...g, hasImportedReactions: true } : g));
      toast(`Đã nạp ${result.importedReactorUids} người thả cảm xúc từ Zalo Web`, "success");
      addActivity("Nhập cảm xúc Zalo Web", `${result.groupName}: ${result.importedReactorUids} UID cảm xúc`, "success");
    } catch (error) { toast((error as Error).message, "error"); }
  };

  const handleScanMulti = async (grids: string[]) => {
    setSection("members");
    try {
      await apiFetch("/api/scan-multi", {
        method: "POST",
        body: JSON.stringify({ grids, detail: true, chat: true, pages: 0 }),
      });
      if (multiTimer.current) clearInterval(multiTimer.current);
      multiTimer.current = setInterval(async () => {
        const s = await apiFetch<MultiScanStatus>("/api/scan-multi/status");
        setMultiScan(s);
        if (!s.running) {
          if (multiTimer.current) clearInterval(multiTimer.current);
          setMembers(s.members || []);
          setSelectedMembers(new Set((s.members || []).map((m) => m.uid)));
          toast(`Quét gộp hoàn tất: ${s.members?.length || 0} UID duy nhất`, "success");
          addActivity("Quét gộp đa nhóm", `${s.doneGroups} nhóm • ${s.members?.length || 0} UID duy nhất`, "success");
        }
      }, 700);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const handleLookupPhone = async (phone: string) => {
    try {
      const u = await apiFetch<{ uid: string; name: string; zaloName: string; avatar: string; phone: string }>(
        `/api/find-user?phone=${encodeURIComponent(phone)}`
      );
      setMembers((prev) => {
        const map = new Map(prev.map((m) => [m.uid, m]));
        map.set(u.uid, {
          uid: u.uid,
          name: u.name,
          zaloName: u.zaloName,
          avatar: u.avatar,
          groupName: `SĐT: ${u.phone}`,
          isAdmin: false,
          fromChat: false,
        });
        return [...map.values()];
      });
      setSelectedMembers((prev) => new Set(prev).add(u.uid));
      toast(`Tìm thấy: ${u.name}`, "success");
      addActivity("Tra cứu SĐT", `${u.phone} → ${u.name}`, "info");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const handleToggleRealtime = async () => {
    try {
      if (!realtime.active) {
        const s = await apiFetch<RealtimeStatus>("/api/listen/start", { method: "POST" });
        setRealtime(s);
        toast("Đã bật lắng nghe Realtime", "success");
        addActivity("Bắt mem Realtime", "Đã bật lắng nghe tin nhắn nhóm", "info");
      } else {
        const s = await apiFetch<RealtimeStatus>("/api/listen/stop", { method: "POST" });
        setRealtime(s);
        toast("Đã tắt Realtime", "info");
      }
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const handleImportRealtime = async () => {
    const s = await apiFetch<RealtimeStatus>("/api/listen/status");
    if (!s.members?.length) return;
    setMembers((prev) => {
      const map = new Map(prev.map((m) => [m.uid, m]));
      for (const m of s.members) if (!map.has(m.uid)) map.set(m.uid, m);
      return [...map.values()];
    });
    setSelectedMembers((prev) => {
      const next = new Set(prev);
      s.members.forEach((m) => next.add(m.uid));
      return next;
    });
    toast(`Đã nạp ${s.members.length} UID từ Realtime`, "success");
  };

  const handleSyncPhone = async () => {
    try {
      const ownerUid = groups.find((g) => g.grid === scanGrid)?.ownerUid;
      await apiFetch("/api/sync-phone", { method: "POST", body: JSON.stringify({ days: 30, accountUid: ownerUid }) });
      setSyncPhoneState({
        running: true,
        message: "Đang gửi yêu cầu đồng bộ 30 ngày từ điện thoại... Nếu Zalo trên điện thoại hỏi xác nhận, hãy bấm Đồng ý.",
      });

    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  useEffect(() => {
    if (!me?.uid) return;
    let stopped = false;
    let busy = false;
    const poll = async () => {
      if (busy) return;
      busy = true;
      try {
        const st = await apiFetch<{ running: boolean; status: string; message?: string; error?: string; completedAt?: string }>("/api/sync-phone/status");
        if (!stopped) {
          setSyncPhoneState({ running: st.running, status: st.status, message: st.message || st.error || "", completedAt: st.completedAt });
          await syncRealtime();
          const local = await apiFetch<{ groups: ZaloGroup[] }>("/api/activity/groups");
          if (!stopped) setGroups((previous) => {
            const merged = new Map(previous.map((g) => [g.grid, g]));
            for (const g of local.groups) merged.set(g.grid, { ...g, ...merged.get(g.grid), hasImportedReactions: true });
            return [...merged.values()];
          });
        }
      } catch { /* keep the last known sync state during a brief connection failure */ }
      finally { busy = false; }
    };
    void poll();
    const timer = setInterval(poll, 2000);
    return () => { stopped = true; clearInterval(timer); };
  }, [me?.loggedIn, me?.uid]);

  useEffect(() => {
    if (!syncPhoneState.completedAt || syncPhoneState.status !== "done" || !me?.uid) return;
    const key = `${me.uid}:${syncPhoneState.completedAt}`;
    if (loggedSyncResults.current.has(key)) return;
    loggedSyncResults.current.add(key);
    addActivity("Đồng bộ điện thoại", syncPhoneState.message || "Đã đồng bộ dữ liệu điện thoại", "success");
  }, [syncPhoneState.completedAt, syncPhoneState.status, syncPhoneState.message, me?.uid, addActivity]);

  const selectedActivityKey = (realtime.members || [])
    .filter((m) => (m.groupId || m.groupName) === scanGrid)
    .map((m) => `${m.uid}:${Boolean(m.fromReaction)}`).sort().join(",");

  useEffect(() => {
    const hasImport = groups.some((g) => g.grid === scanGrid && g.hasImportedReactions);
    if ((!syncPhoneState.completedAt && !selectedActivityKey && !hasImport) || !scanGrid || syncPhoneState.running) return;
    // Use saved group activity immediately; do not re-download Cloud history.
    void handleScanGroup(scanGrid, { detail: true, chat: false, pages: 0, cached: true });
  }, [syncPhoneState.completedAt, syncPhoneState.running, scanGrid, selectedActivityKey]);

  const startJobPolling = () => {
    setJob((prev) => ({ ...prev, running: true }));
    if (jobTimer.current) clearInterval(jobTimer.current);
    const poll = async () => {
      try {
        const j = await apiFetch<JobStatus>("/api/job");
        setJob(j);
        if (!j.running && jobTimer.current) {
          clearInterval(jobTimer.current);
          jobTimer.current = null;
          toast(`Tác vụ hoàn tất: ${j.sent || 0}/${j.total || 0} thành công`, j.errors ? "warning" : "success");
        }
      } catch {
        /* ignore */
      }
    };
    poll();
    jobTimer.current = setInterval(poll, 500);
  };

  const handleStopJob = async () => {
    try {
      await apiFetch("/api/job/stop", { method: "POST" });
      toast("Đang dừng tác vụ...", "info");
      const j = await apiFetch<JobStatus>("/api/job");
      setJob(j);
    } catch {
      /* ignore */
    }
  };

  const buildNamesMap = () => {
    const map: Record<string, string> = {};
    groups.forEach((g) => (map[g.grid] = g.name));
    friends.forEach((f) => (map[f.uid] = f.name || f.zaloName));
    members.forEach((m) => (map[m.uid] = m.name || m.zaloName));
    return map;
  };

  const handleStartSend = async (payload: {
    targetType: "group" | "user";
    idsRaw: string;
    msg: string;
    delay: number;
    dry: boolean;
    repeatCount: number;
    maxTargets: number;
    files?: { name: string; base64: string }[];
    fileIds?: string[];
  }) => {
    try {
      await apiFetch("/api/send", {
        method: "POST",
        body: JSON.stringify({ ...payload, namesMap: buildNamesMap() }),
      });
      startJobPolling();
      addActivity("Gửi thông báo", `Bắt đầu gửi (${payload.repeatCount} lần/đối tượng)`, "info");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const handleStartInvite = async (payload: { grid: string; link?: string; idsRaw: string; batch: number; delay: number; dry: boolean; maxTargets: number }) => {
    try {
      await apiFetch("/api/invite", { method: "POST", body: JSON.stringify(payload) });
      startJobPolling();
      addActivity("Mời thành viên", `Nhóm ${payload.grid || payload.link || ""}`, "info");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const handleStartAddFriend = async (payload: { idsRaw: string; msg: string; delay: number; dry: boolean; maxTargets: number }) => {
    try {
      await apiFetch("/api/add-friends", {
        method: "POST",
        body: JSON.stringify({ ...payload, namesMap: buildNamesMap() }),
      });
      startJobPolling();
      addActivity("Kết bạn hàng loạt", `Đang gửi lời mời kết bạn`, "info");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const handleCreateGroup = async (name: string, idsRaw: string) => {
    try {
      const r = await apiFetch<{ groupId: string; successCount: number; errorMembers: string[] }>("/api/create-group", {
        method: "POST",
        body: JSON.stringify({ name, idsRaw }),
      });
      toast(`Đã tạo nhóm ${name} (${r.successCount} thành viên)`, "success");
      addActivity("Tạo nhóm mới", `${name} (ID: ${r.groupId})`, "success");
      loadGroups();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const handleJoinGroups = async (linksRaw: string, delay: number) => {
    try {
      await apiFetch("/api/join-groups", {
        method: "POST",
        body: JSON.stringify({ linksRaw, delay, maxTargets: settings.defaultMaxTargets }),
      });
      startJobPolling();
      addActivity("Tham gia nhóm hàng loạt", "Đang tự động tham gia theo danh sách link", "info");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text-primary)]">
      <Sidebar
        active={section}
        onSelect={setSection}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
        counts={{ accounts: accounts.length, groups: groups.length, friends: friends.length, members: members.length }}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Header
          section={section}
          me={me}
          accounts={accounts}
          loadingMe={loadingMe}
          maskSensitive={settings.maskSensitive}
          theme={theme}
          onToggleTheme={toggleTheme}
          onRefresh={loadMe}
          onOpenQr={handleOpenQr}
          onSwitchAccount={handleSwitchAccount}
          onLogout={handleLogout}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          notifications={activities}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {section === "overview" ? (
            <OverviewView
              groups={groups}
              friends={friends}
              members={members}
              realtime={realtime}
              activities={activities}
              onNavigate={setSection}
              onScanGroup={(grid) => handleScanGroup(grid)}
            />
          ) : null}

          {section === "accounts" ? (
            <AccountsView
              accounts={accounts}
              activeUid={me?.uid}
              checking={checkingAccounts}
              onCheckAll={handleCheckAllAccounts}
              onAddQr={handleOpenQr}
              onSwitch={handleSwitchAccount}
              onLogout={handleLogout}
            />
          ) : null}

          {section === "groups" ? (
            <GroupsView
              groups={groups}
              loading={loadingGroups}
              selectedIds={selectedGroups}
              onToggleSelect={(grid) =>
                setSelectedGroups((prev) => {
                  const next = new Set(prev);
                  if (next.has(grid)) next.delete(grid);
                  else next.add(grid);
                  return next;
                })
              }
              onSelectMany={(grids, checked) =>
                setSelectedGroups((prev) => {
                  const next = new Set(prev);
                  grids.forEach((g) => (checked ? next.add(g) : next.delete(g)));
                  return next;
                })
              }
              onClearSelect={() => setSelectedGroups(new Set())}
              onRefresh={loadGroups}
              onScanGroup={(grid) => handleScanGroup(grid)}
              onScanMulti={handleScanMulti}
              onInviteToGroup={(grid) => {
                setInviteTargetGrid(grid);
                setMsgMode("invite");
                setSection("messaging");
              }}
              onSendToSelected={(grids) => {
                setSelectedSendTargets(new Set(grids));
                setSendType("group");
                setMsgMode("send");
                setSection("messaging");
              }}
            />
          ) : null}

          {section === "friends" ? (
            <FriendsView
              friends={friends}
              loading={loadingFriends}
              maskSensitive={settings.maskSensitive}
              selectedIds={selectedFriends}
              onToggleSelect={(uid) =>
                setSelectedFriends((prev) => {
                  const next = new Set(prev);
                  if (next.has(uid)) next.delete(uid);
                  else next.add(uid);
                  return next;
                })
              }
              onSelectMany={(uids, checked) =>
                setSelectedFriends((prev) => {
                  const next = new Set(prev);
                  uids.forEach((u) => (checked ? next.add(u) : next.delete(u)));
                  return next;
                })
              }
              onClearSelect={() => setSelectedFriends(new Set())}
              onRefresh={loadFriends}
              onAction={(action, uids) => {
                if (action === "invite") {
                  setInviteIdsText(uids.join("\n"));
                  setMsgMode("invite");
                  setSection("messaging");
                } else if (action === "send") {
                  setSelectedSendTargets(new Set(uids));
                  setSendType("friend");
                  setMsgMode("send");
                  setSection("messaging");
                } else {
                  setCreateIdsText(uids.join("\n"));
                  setSection("logs");
                }
              }}
            />
          ) : null}

          {section === "members" ? (
            <MembersView
              groups={groups}
              members={members}
              loading={loadingMembers}
              maskSensitive={settings.maskSensitive}
              selectedGrid={scanGrid}
              onSelectGrid={(grid) => { setSelectedMembers(new Set()); setScanGrid(grid); }}
              scanMeta={scanMeta}
              multiScan={multiScan}
              realtime={realtime}
              selectedIds={selectedMembers}
              onToggleSelect={(uid) =>
                setSelectedMembers((prev) => {
                  const next = new Set(prev);
                  if (next.has(uid)) next.delete(uid);
                  else next.add(uid);
                  return next;
                })
              }
              onSelectMany={(uids, checked) =>
                setSelectedMembers((prev) => {
                  const next = new Set(prev);
                  uids.forEach((u) => (checked ? next.add(u) : next.delete(u)));
                  return next;
                })
              }
              onClearSelect={() => setSelectedMembers(new Set())}
              onScanGroup={handleScanGroup}
              onStopMultiScan={() => apiFetch("/api/scan-multi/stop", { method: "POST" })}
              onLookupPhone={handleLookupPhone}
              onToggleRealtime={handleToggleRealtime}
              onImportRealtime={handleImportRealtime}
              onImportWebReactions={handleImportWebReactions}
              onConnectWeb={handleConnectWeb}
              onLoadProfiles={handleLoadProfiles}
              onSyncPhone={handleSyncPhone}
              syncPhoneRunning={syncPhoneState.running}
              syncPhoneMessage={syncPhoneState.message}
              syncPhoneCompleted={syncPhoneState.status === "done" && Boolean(syncPhoneState.completedAt)}
              onAction={(action, uids) => {
                if (action === "invite" || action === "addfriend") {
                  setInviteIdsText(uids.join("\n"));
                  setMsgMode(action);
                  setSection("messaging");
                } else if (action === "send") {
                  setSelectedSendTargets(new Set(uids));
                  setSendType("user");
                  setMsgMode("send");
                  setSection("messaging");
                } else {
                  setCreateIdsText(uids.join("\n"));
                  setSection("logs");
                }
              }}
            />
          ) : null}

          {section === "messaging" ? (
            <MessagingView
              mode={msgMode}
              onModeChange={setMsgMode}
              groups={groups}
              friends={friends}
              members={members}
              settings={settings}
              job={job}
              sendType={sendType}
              onSendTypeChange={setSendType}
              selectedSendTargets={selectedSendTargets}
              onToggleSendTarget={(id) =>
                setSelectedSendTargets((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              onSelectManySendTargets={(ids, checked) =>
                setSelectedSendTargets((prev) => {
                  const next = new Set(prev);
                  ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
                  return next;
                })
              }
              inviteTargetGrid={inviteTargetGrid}
              onInviteTargetGridChange={setInviteTargetGrid}
              inviteIdsText={inviteIdsText}
              onInviteIdsTextChange={setInviteIdsText}
              onStartSend={handleStartSend}
              onStartInvite={handleStartInvite}
              onStartAddFriend={handleStartAddFriend}
              onStopJob={handleStopJob}
            />
          ) : null}

          {section === "logs" ? (
            <LogsView
              activities={activities}
              createIdsText={createIdsText}
              onCreateIdsTextChange={setCreateIdsText}
              onCreateGroup={handleCreateGroup}
              onJoinGroups={handleJoinGroups}
              job={job}
              onStopJob={handleStopJob}
              defaultJoinDelay={settings.defaultJoinDelay}
            />
          ) : null}

          {section === "settings" ? (
            <SettingsView
              theme={theme}
              onToggleTheme={toggleTheme}
              settings={settings}
              onUpdateSettings={updateSettings}
              onResetSettings={resetSettings}
              me={me}
            />
          ) : null}
        </main>
      </div>

      <Modal open={Boolean(webBridge)} onClose={() => setWebBridge(null)} title="Kết nối dữ liệu thật từ Zalo Web" description="Mỗi tài khoản được lưu riêng theo UID nguồn.">
        <div className="space-y-4 text-sm">
          <p>1. <a className="text-blue-400 underline" href="/api/web-activity/extension.zip" download>Tải tiện ích</a>, giải nén. Mở chrome://extensions, bật Chế độ nhà phát triển, chọn Tải tiện ích đã giải nén và chọn thư mục vừa giải nén.</p>
          <p>2. Mở chat.zalo.me bằng tài khoản đã thêm vào tool. Mở tiện ích, dán mã kết nối bên dưới rồi bấm Lưu kết nối và Lấy dữ liệu tài khoản này.</p>
          <textarea readOnly className="w-full rounded border bg-transparent p-2" value={webBridge?.pairingCode || ""} aria-label="Mã kết nối Zalo Web" />
          <Button onClick={() => navigator.clipboard.writeText(webBridge?.pairingCode || "")}>Sao chép mã</Button>
          <p>Tiện ích tự nạp khi đổi tài khoản hoặc kho cảm xúc thay đổi. Tool tự cập nhật bảng. Mỗi người chỉ tính một lần trong mỗi nhóm.</p>
          <p>Chỉ thu người có bằng chứng trong dữ liệu Web đã lưu. Mở tin nhắn cũ và danh sách cảm xúc để Web tải thêm dữ liệu, sau đó bấm Lấy dữ liệu tài khoản này. Chưa bảo đảm đủ toàn bộ thành viên nhóm.</p>
        </div>
      </Modal>

      {/* QR Login Modal */}
      <Modal
        open={qrModalOpen}
        onClose={() => {
          if (qrTimer.current) clearInterval(qrTimer.current);
          setQrModalOpen(false);
        }}
        title="Đăng nhập Zalo bằng mã QR"
        description="Quét bằng ứng dụng Zalo trên điện thoại để kết nối phiên làm việc"
        footer={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              if (qrTimer.current) clearInterval(qrTimer.current);
              setQrModalOpen(false);
            }}
          >
            Đóng
          </Button>
        }
      >
        <div className="flex flex-col items-center text-center space-y-3">
          {loginStatus.qrDataUrl ? (
            <img
              src={loginStatus.qrDataUrl}
              alt="Mã QR Zalo"
              className="w-52 h-52 rounded-xl bg-white p-2 border border-[var(--border)]"
            />
          ) : (
            <div className="w-52 h-52 rounded-xl skeleton" />
          )}
          <p className="text-xs text-[var(--text-secondary)]">
            {loginStatus.status === "scanned"
              ? "Đã quét mã! Hãy bấm Xác nhận trên điện thoại."
              : loginStatus.status === "ok"
              ? "Đăng nhập thành công!"
              : loginStatus.status === "error"
              ? `Lỗi: ${loginStatus.error}`
              : "Đang chờ quét mã QR..."}
          </p>
        </div>
      </Modal>
    </div>
  );
}

export default function Page() {
  return (
    <ToastProvider>
      <DashboardShell />
    </ToastProvider>
  );
}
