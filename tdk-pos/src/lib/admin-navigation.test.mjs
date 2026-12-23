import assert from "node:assert/strict";
import test from "node:test";
import { adminNavigation, getAdminNavigationItems, groupContainsPath, isNavigationGroup, linkIsActive } from "./admin-navigation.ts";

const groupIds = items => items.filter(isNavigationGroup).map(item => item.id);

test("OWNER navigation keeps every authorized management group", () => {
  const items = getAdminNavigationItems({ canAccessSecurity: true, canManageHosLayout: true, canManageMenu: true, canManageWebtoon: true });
  assert.deepEqual(groupIds(items), ["sales", "menus", "store-guide", "qr-settings", "pos-settings", "kds-settings", "hos-settings", "tdktv", "printing", "security"]);
  assert.deepEqual(items.find(item=>item.id==="store-guide").children.map(child=>child.label), ["매장 안내정보", "고객용 AI 역할", "직원용 AI 역할"]);
  assert.ok(items.some(item=>!isNavigationGroup(item)&&item.label==="TDK 웹툰 관리"&&item.href==="/tdkadm/webtoons"));
  assert.equal(items.some(item=>isNavigationGroup(item)&&["localization","information"].includes(item.id)),false);
  assert.equal(items.find(item=>item.id==="menus").children.some(child=>child.href==="/tdkadm/information/menu"),true);
  const security = items.find(item => item.id === "security");
  assert.deepEqual(security.children.slice(1, 4).map(child => child.href), ["/tdkadm/security/api", "/tdkadm/ai/models", "/tdkadm/ai/settings"]);
  assert.ok(groupContainsPath(security, "/tdkadm/ai/settings"));
  assert.ok(groupContainsPath(security, "/tdkadm/ai/models"));
  const hos = items.find(item => item.id === "hos-settings");
  assert.deepEqual(hos.children.map(child => child.href), ["/tdkadm/hos/table-layout", "/tdkadm/hos/person-settings"]);
  assert.ok(items.find(item => item.id === "security").children.some(child => child.href === "/tdkadm/security/devices"));
  assert.ok(items.some(item => !isNavigationGroup(item) && item.href === "/tdkadm/business-hours"));
});

test("ordinary staff retain allowed menus and cannot see restricted management groups", () => {
  const items = getAdminNavigationItems({});
  assert.deepEqual(items.filter(item => !isNavigationGroup(item)).map(item => item.label), ["대시보드", "고객 관리"]);
  assert.deepEqual(groupIds(items), ["sales", "menus", "store-guide", "pos-settings", "kds-settings", "tdktv", "printing"]);
  assert.deepEqual(items.find(item=>item.id==="menus").children.map(child=>child.href),["/tdkadm/information/menu"]);
  assert.ok(!groupIds(items).includes("security"));
  assert.ok(!items.some(item => !isNavigationGroup(item) && item.href === "/tdkadm/business-hours"));
});

test("OWNER can open fan management under QR at its existing URL without designated security-owner access", () => {
  const items = getAdminNavigationItems({ canManageHosLayout: true, canManageMenu: true });
  const qr = items.find(item => item.id === "qr-settings");
  assert.deepEqual(qr.children.map(child => child.label), ["QR 홈 설정", "QR 주문 설정", "안내문", "QR 주문 운영 설정", "QR 발행·관리", "선풍기관리", "인증버튼"]);
  assert.deepEqual(items.filter(isNavigationGroup).filter(item => groupContainsPath(item, "/tdkadm/fans")), [qr]);
  assert.deepEqual(qr.children.filter(child => linkIsActive("/tdkadm/fans", child.href)), [{ label: "선풍기관리", href: "/tdkadm/fans" }]);
  assert.ok(!groupIds(items).includes("security"));
});

test("MANAGER receives menu, QR, and webtoon access without OWNER-only HOS or security", () => {
  const items = getAdminNavigationItems({ canManageMenu: true, canManageWebtoon: true });
  assert.deepEqual(groupIds(items), ["sales", "menus", "store-guide", "qr-settings", "pos-settings", "kds-settings", "tdktv", "printing"]);
  const qr = items.find(item => item.id === "qr-settings");
  assert.deepEqual(qr.children.map(child => child.href), ["/tdkadm/qr/title", "/tdkadm/qr/order-title", "/tdkadm/qr/notices", "/tdkadm/qr/order-settings", "/tdkadm/qr-codes", "/tdkadm/qr/auth-guide"]);
  assert.deepEqual(qr.children.filter(child => linkIsActive("/tdkadm/qr/order-title", child.href)).map(child => child.label), ["QR 주문 설정"]);
  assert.ok(items.some(item => !isNavigationGroup(item) && item.href === "/tdkadm/business-hours"));
});

test("webtoon link is limited to menu managers", () => {
  assert.equal(getAdminNavigationItems({ canManageMenu: true }).some(item => !isNavigationGroup(item) && item.href === "/tdkadm/webtoons"), false);
  assert.equal(getAdminNavigationItems({ canManageWebtoon: true }).some(item => !isNavigationGroup(item) && item.href === "/tdkadm/webtoons"), true);
});

test("menu-only navigation reuses the canonical menu group and child routes", () => {
  const canonical = adminNavigation.find(item => isNavigationGroup(item) && item.id === "menus");
  const [menuOnly] = getAdminNavigationItems({ menuOnly: true, canManageMenu: true });
  assert.equal(menuOnly, canonical);
  assert.deepEqual(getAdminNavigationItems({ menuOnly: true, canManageMenu: false }), []);
});
