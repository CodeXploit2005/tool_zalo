"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityEntry,
  JobStatus,
  LoginStatus,
  MeResponse,
  MultiScanStatus,
  NavSection,
  PhoneSyncStatus,
  RealtimeStatus,
  SystemSettings,
  ZaloAccount,
  ZaloFriend,
  ZaloGroup,
  ZaloMember,
  ZdbSyncStatus,
} from "@/types/zalo";
import { apiFetch } from "@/lib/api";
import { mergeGroupActivity } from "@/lib/group-sync.mjs";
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);

  const [me, setMe] = useState<MeResponse | null>(null);
  const [accounts, setAccounts] = useState<ZaloAccount[]>([]);
  const [checkingAccounts, setCheckingAccounts] = useState(false);
  const [loadingMe, setLoadingMe] = useState(false);

  const [groupCatalogReady, setGroupCatalogReady] = useState(false);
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
  const [syncPhoneState, setSyncPhoneState] = useState<PhoneSyncStatus>({ running: false, status: "idle", message: "" });
  const [zdbState, setZdbState] = useState<ZdbSyncStatus>({ running: false, status: "idle", message: "" });
  const [syncSubmitting, setSyncSubmitting] = useState<"phone" | "zdb" | null>(null);
  const syncSubmission = useRef<"phone" | "zdb" | null>(null);
  const syncStatusRevision = useRef(0);
  const syncOwner = groups.find(group => group.grid === scanGrid)?.ownerUid || me?.uid;
  const syncContext = useRef({ owner: syncOwner, grid: scanGrid });
  const syncResultFloor = useRef({ owner: syncOwner, phone: 0, zdb: 0 });
  if (syncResultFloor.current.owner !== syncOwner) syncResultFloor.current = { owner: syncOwner, phone: 0, zdb: 0 };
  syncContext.current = { owner: syncOwner, grid: scanGrid };

  const addActivity = useCallback((title: string, detail: string, status: ActivityEntry["status"] = "info") => {
    const time = new Date().toLocaleTimeString("vi-VN", { hour12: false });
    setActivities((prev) => [{ id: `${Date.now()}-${Math.random()}`, time, title, detail, status }, ...prev.slice(0, 49)]);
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
      const d = await apiFetch<{ groups: ZaloGroup[] }>(mergeAll ? "/api/groups?all=1&force=1" : "/api/groups?force=1");
      const local = await apiFetch<{ groups: ZaloGroup[] }>("/api/activity/groups");
      const current = mergeGroupActivity(d.groups || [], local.groups || []);
      setGroups(current);
      setGroupCatalogReady(true);
      const joined = new Set(current.map(group => group.grid));
      setSelectedGroups(previous => new Set([...previous].filter(grid => joined.has(grid))));
      setScanGrid(previous => joined.has(previous) ? previous : current[0]?.grid || "");
      setMembers(previous => previous.filter(member => !member.groupId || joined.has(member.groupId)));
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
      const local = await apiFetch<{ groups: ZaloGroup[] }>("/api/activity/groups").catch(() => null);
      if (!d.loggedIn && local?.groups?.length) {
        setGroups(local.groups);
        setScanGrid((previous) => previous || local.groups[0].grid);
      }
      if (d.loggedIn) {
        syncRealtime();
        await loadGroups();
        await loadFriends();
      }
    } catch (e) {
      setMe(previous => ({
        ...previous,
        loggedIn: false,
        reason: "upstream_unavailable",
        error: (e as Error).message,
      }));
      toast((e as Error).message, "error");
    } finally {
      setLoadingMe(false);
    }
  }, [loadGroups, loadFriends, syncRealtime, toast]);

  useEffect(() => {
    const unavailable = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string; reason?: string; accountUid?: string }>).detail;
      if (detail?.accountUid && detail.accountUid !== me?.uid) return;
      setMe(previous => previous ? { ...previous, loggedIn: false, error: detail?.message || "Cần đăng nhập lại Zalo.", reason: detail?.reason } : previous);
      setRealtime(previous => ({ ...previous, active: false }));
      setGroups(previous => previous.filter(group => group.hasSavedActivity || group.hasImportedReactions));
    };
    window.addEventListener("zalo-session-unavailable", unavailable);
    return () => window.removeEventListener("zalo-session-unavailable", unavailable);
  }, [me?.uid]);

  const clearAccountData = () => {
    memberRequest.current++;
    setMe(null);
    setRealtime({ active: false, count: 0, error: null, members: [] });
    setGroups([]);
    setGroupCatalogReady(false);
    setFriends([]);
    setMembers([]);
    setSelectedGroups(new Set());
    setSelectedFriends(new Set());
    setSelectedMembers(new Set());
    setSelectedSendTargets(new Set());
    setScanMeta(null);
    setScanGrid("");
    syncStatusRevision.current++;
    setSyncPhoneState({ running: false, status: "idle", message: "" });
    setZdbState({ running: false, status: "idle", message: "" });
  };

  const handleSwitchAccount = async (uid: string) => {
    if (uid === me?.uid) {
      await loadMe();
      return;
    }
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
      const selected = res.accounts.find(account => account.uid === res.activeUid);
      if (selected) {
        setMe(previous => ({
          ...previous,
          uid: selected.uid,
          name: selected.name,
          avatar: selected.avatar,
          phone: selected.phone,
          savedAt: selected.savedAt,
          loggedIn: selected.live === true,
          reason: selected.checkReason,
          error: selected.checkError,
        }));
        if (!selected.live) setRealtime(previous => ({ ...previous, active: false }));
      }
      const live = (res.accounts || []).filter((a) => a.live).length;
      toast(`Đã kiểm tra ${res.accounts?.length || 0} tài khoản (${live} Live)`, "success");
      addActivity("Kiểm tra tài khoản", `${live}/${res.accounts?.length || 0} tài khoản hoạt động`, "info");
      if (selected?.live && !me?.loggedIn) {
        await loadMe();
        setAccounts(res.accounts);
      }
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
      const useSaved = opts.cached || ((selectedGroup?.hasImportedReactions || selectedGroup?.hasSavedActivity) && !me?.loggedIn);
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
        toast(`Đã ${useSaved ? "nạp dữ liệu đã lưu" : "quét"}: ${d.members?.length || 0} UID từ ${d.groupName}`, d.members?.length ? "success" : "warning");
        addActivity("Quét thành viên", `${d.groupName}: ${d.members?.length || 0}/${d.totalMember} UID`, d.members?.length ? "success" : "warning");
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
        setRealtime(previous => ({ ...previous, ...s }));
        toast(s.active ? "Đã kết nối Realtime" : "Đang thiết lập kết nối Realtime…", s.active ? "success" : "info");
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

  const handleSyncPhone = async (days = 30) => {
    if (syncSubmission.current || syncPhoneState.running || zdbState.running || !syncOwner) return;
    const owner = syncOwner;
    syncSubmission.current = "phone";
    syncResultFloor.current.phone = Date.now();
    syncStatusRevision.current++;
    setSyncSubmitting("phone");
    setSyncPhoneState({ running: true, status: "connecting", accountUid: owner, days, message: "Đang mở kết nối Zalo để gửi yêu cầu tới điện thoại…" });
    try {
      const job = await apiFetch<Partial<PhoneSyncStatus>>("/api/sync-phone", { method: "POST", body: JSON.stringify({ days, accountUid: owner }) });
      if (syncContext.current.owner === owner) {
        if (job.startedAt) syncResultFloor.current.phone = Date.parse(job.startedAt);
        setSyncPhoneState({ running: true, status: "connecting", message: "Đang gửi yêu cầu đồng bộ tới điện thoại…", ...job, accountUid: owner, days });
      }
    } catch (e) {
      if (syncContext.current.owner === owner) setSyncPhoneState({ running: false, status: "error", accountUid: owner, days, message: (e as Error).message });
      toast((e as Error).message, "error");
    } finally {
      syncStatusRevision.current++;
      syncSubmission.current = null;
      setSyncSubmitting(null);
    }
  };

  const handleSyncZdb = async () => {
    if (!scanGrid || !syncOwner || syncSubmission.current || syncPhoneState.running || zdbState.running) return;
    const owner = syncOwner;
    const grid = scanGrid;
    syncSubmission.current = "zdb";
    syncResultFloor.current.zdb = Date.now();
    syncStatusRevision.current++;
    setSyncSubmitting("zdb");
    setZdbState({ running: true, status: "connecting", accountUid: owner, grid, message: "Đang mở kết nối Zalo để yêu cầu gói dữ liệu điện thoại…" });
    try {
      const job = await apiFetch<ZdbSyncStatus>("/api/sync-zdb", { method: "POST", body: JSON.stringify({ grid, accountUid: owner }) });
      if (syncContext.current.owner === owner) {
        if (job.startedAt) syncResultFloor.current.zdb = Date.parse(job.startedAt);
        setZdbState(job);
      }
    } catch (error) {
      if (syncContext.current.owner === owner) setZdbState({ running: false, status: "error", accountUid: owner, grid, message: (error as Error).message });
      toast((error as Error).message, "error");
    } finally {
      syncStatusRevision.current++;
      syncSubmission.current = null;
      setSyncSubmitting(null);
    }
  };

  useEffect(() => {
    setSyncPhoneState(previous => previous.accountUid === syncOwner ? previous : { running: false, status: "idle", message: "", accountUid: syncOwner });
    setZdbState(previous => previous.accountUid === syncOwner ? previous : { running: false, status: "idle", message: "", accountUid: syncOwner });
    if (!syncOwner) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let lastActivityPoll = 0;
    let lastCompleted = "";
    const accountParam = `accountUid=${encodeURIComponent(syncOwner)}`;
    const poll = async () => {
      let delay = 2000;
      const revision = syncStatusRevision.current;
      try {
        if (syncSubmission.current) { delay = 750; return; }
        const [phone, zdb] = await Promise.all([
          apiFetch<PhoneSyncStatus>(`/api/sync-phone/status?${accountParam}`),
          apiFetch<ZdbSyncStatus>(`/api/sync-zdb/status?${accountParam}`),
        ]);
        if (stopped || revision !== syncStatusRevision.current || syncContext.current.owner !== syncOwner) { delay = 750; return; }
        const latestPhone = Math.max(Date.parse(phone.startedAt || "") || 0, Date.parse(phone.completedAt || "") || 0) >= syncResultFloor.current.phone;
        const latestZdb = Math.max(Date.parse(zdb.startedAt || "") || 0, Date.parse(zdb.completedAt || "") || 0) >= syncResultFloor.current.zdb;
        if (latestPhone) setSyncPhoneState({ ...phone, accountUid: syncOwner, message: phone.message || phone.error || "" });
        if (latestZdb) setZdbState({ ...zdb, accountUid: syncOwner, message: zdb.message || zdb.error || "" });
        delay = phone.running || zdb.running ? 750 : 2000;
        const completed = `${phone.completedAt || ""}:${zdb.completedAt || ""}`;
        if (Date.now() - lastActivityPoll >= 2000 || completed !== lastCompleted) {
          lastActivityPoll = Date.now();
          lastCompleted = completed;
          void syncRealtime();
          const local = await apiFetch<{ groups: ZaloGroup[]; membership?: { accountUid: string; grids: string[] } }>(`/api/activity/groups?${accountParam}`);
          if (!stopped && revision === syncStatusRevision.current) setGroups((previous) => {
            const joined = local.membership ? new Set(local.membership.grids) : null;
            const current = joined ? previous.filter(group => (group.ownerUid && group.ownerUid !== local.membership?.accountUid) || joined.has(group.grid)) : previous;
            return mergeGroupActivity(current, local.groups || [], { allowSavedOnly: !me?.loggedIn });
          });
        }
      } catch { /* keep the last known sync state during a brief connection failure */ }
      finally { if (!stopped) timer = setTimeout(poll, delay); }
    };
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [me?.loggedIn, syncOwner, syncRealtime]);

  useEffect(() => {
    for (const [kind, result] of [["Tin nhắn điện thoại", syncPhoneState], ["ZDB điện thoại", zdbState]] as const) {
      if (result.running || !result.completedAt || !(result.syncCompleted || result.status === "done")) continue;
      const key = `${kind}:${result.accountUid}:${result.completedAt}`;
      if (loggedSyncResults.current.has(key)) continue;
      loggedSyncResults.current.add(key);
      toast(result.message || "Đã đồng bộ dữ liệu điện thoại", "success");
      addActivity(kind, result.message || "Đã đồng bộ dữ liệu điện thoại", "success");
    }
  }, [syncPhoneState, zdbState, addActivity, toast]);

  useEffect(() => {
    if (!groupCatalogReady || !scanGrid || groups.some(group => group.grid === scanGrid)) return;
    memberRequest.current++;
    setScanGrid(""); setMembers([]); setScanMeta(null); setSelectedMembers(new Set());
  }, [groups, groupCatalogReady, scanGrid]);

  const groupActivityRevision = groups.find(g => g.grid === scanGrid)?.activityUpdatedAt || "";
  const selectedActivityKey = (realtime.members || [])
    .filter((m) => (m.groupId || m.groupName) === scanGrid)
    .map((m) => `${m.uid}:${Boolean(m.fromReaction)}`).sort().join(",") + (groupActivityRevision ? `:${groupActivityRevision}` : "");

  useEffect(() => {
    const hasImport = groups.some((g) => g.grid === scanGrid && (g.hasImportedReactions || g.hasSavedActivity));
    const phoneCompleted = syncPhoneState.syncCompleted || syncPhoneState.status === "done";
    const zdbCompleted = zdbState.syncCompleted || zdbState.status === "done";
    if ((!phoneCompleted && !zdbCompleted && !selectedActivityKey && !hasImport) || !scanGrid || syncPhoneState.running || zdbState.running) return;
    // Use saved group activity immediately; do not re-download Cloud history.
    void handleScanGroup(scanGrid, { detail: true, chat: false, pages: 0, cached: true });
  }, [syncPhoneState.completedAt, syncPhoneState.running, zdbState.completedAt, zdbState.running, scanGrid, selectedActivityKey]);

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
              connected={Boolean(me?.loggedIn)}
              sessionReason={me?.reason}
              sessionError={me?.error}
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
              onLoadProfiles={handleLoadProfiles}
              sessionConnected={Boolean(me?.loggedIn)}
              sessionMessage={me?.error || ""}
              onSyncPhone={handleSyncPhone}
              syncPhoneState={syncPhoneState}
              syncSubmitting={syncSubmitting}
              accountUid={syncOwner}
              onSyncZdb={handleSyncZdb}
              zdbState={zdbState}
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
