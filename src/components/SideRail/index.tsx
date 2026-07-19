import "./style.css";

import {
  Button,
  Icon,
  type IconName,
  Menu,
  Popover,
  Position,
} from "@blueprintjs/core";
import { type ReactNode, useEffect, useState } from "react";

import AboutDialog from "@/components/AboutDialog";
import { licenseStatusKey } from "@/features/licensing/licenseLabels";
import { useLicenseStatus } from "@/features/licensing/useLicenseStatus";
import { langFormat } from "@/lang";

// Persistent left navigation shell shared by the Library / Sequencing / Tasks /
// Tools workspaces, with a compact editor mode for continuity while editing. The rail
// owns app-level navigation, a collapsible width, and the bottom user/account
// hub (language, theme, license center, plus any page-scoped maintenance injected via
// `menuItems`). Pages render their own content in the right pane and may inject
// a contextual section via `children` (e.g. the Library folder list).

export type RailModule =
  | "library"
  | "sequencing"
  | "attachments"
  | "tasks"
  | "tools";

export const APP_NAME = "CloneBench";

type NavLeaf = {
  id: RailModule;
  path: string;
  icon: IconName;
  labelKey: string;
  feature?: boolean;
  disabled?: boolean;
  hintKey?: string;
};

type NavGroup = {
  id: string;
  labelKey: string;
  children: NavLeaf[];
};

type NavEntry = NavGroup | NavLeaf;

const isGroup = (entry: NavEntry): entry is NavGroup => "children" in entry;

// The Data umbrella groups the sequence library, sequencing data, and managed
// attachments; Tasks and Tools sit beside it as peers. See
// docs/DATA_TASKS_TOOLS_IA.md §4. Sequencing assets now live under the physical
// Data route; running and reviewing analyses live under Tasks.
const NAV: NavEntry[] = [
  {
    id: "data",
    labelKey: "rail.data",
    children: [
      {
        id: "library",
        path: "/library",
        icon: "database",
        labelKey: "rail.library",
      },
      {
        id: "sequencing",
        path: "/data/sequencing",
        icon: "timeline-events",
        labelKey: "rail.sequencing",
        feature: true,
      },
      {
        id: "attachments",
        path: "/data/sequencing?view=attachments",
        icon: "paperclip",
        labelKey: "rail.attachments",
        feature: true,
      },
    ],
  },
  {
    id: "tasks",
    path: "/tasks",
    icon: "history",
    labelKey: "rail.tasks",
    feature: true,
  },
  { id: "tools", path: "/tools", icon: "wrench", labelKey: "rail.tools" },
];

const LANG_KEY = "lang-storage-key";
const THEME_KEY = "darkTheme";
const COLLAPSE_KEY = "railCollapsed";

// Circular-plasmid mark: a backbone ring with one annotated feature arc and an
// origin tick. Reads as molecular biology, not as an "AI" product.
const RailLogo = () => (
  <svg
    className="ibf-rail__logo"
    viewBox="0 0 32 32"
    role="img"
    aria-label={APP_NAME}
  >
    <circle
      className="ibf-rail__logo-backbone"
      cx="16"
      cy="16"
      r="11"
      fill="none"
      strokeWidth="3"
    />
    <path
      className="ibf-rail__logo-feature"
      d="M16 5 A 11 11 0 0 1 26.5 13"
      fill="none"
      strokeWidth="3"
      strokeLinecap="round"
    />
    <line
      className="ibf-rail__logo-backbone"
      x1="16"
      y1="2"
      x2="16"
      y2="7.5"
      strokeWidth="3"
      strokeLinecap="round"
    />
  </svg>
);

type SideRailProps = {
  active?: RailModule;
  history: { push: (path: string) => void };
  children?: ReactNode;
  compact?: boolean;
  menuItems?: ReactNode;
  navPaths?: Partial<Record<RailModule, string>>;
};

const SideRail = ({
  active,
  history,
  children,
  compact = false,
  menuItems,
  navPaths,
}: SideRailProps) => {
  const [isCn, setIsCn] = useState(
    () => localStorage.getItem(LANG_KEY) === "true",
  );
  const [dark, setDark] = useState(
    () => localStorage.getItem(THEME_KEY) === "true",
  );
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(COLLAPSE_KEY) === "true",
  );
  const [aboutOpen, setAboutOpen] = useState(false);
  const { result: license } = useLicenseStatus();
  const effectiveCollapsed = compact || collapsed;

  useEffect(() => {
    if (!compact) localStorage.setItem(COLLAPSE_KEY, String(collapsed));
  }, [collapsed, compact]);

  const toggleLang = () => {
    const next = !isCn;
    localStorage.setItem(LANG_KEY, String(next));
    setIsCn(next);
    // langFormat resolves the active language at render from localStorage, so a
    // reload is the simplest way to re-render every string consistently.
    window.location.reload();
  };

  const toggleTheme = () => {
    const next = !dark;
    localStorage.setItem(THEME_KEY, String(next));
    document.body.classList.toggle("bp3-dark", next);
    setDark(next);
  };

  const languageLabel = isCn ? "中文" : "English";
  const themeLabel = langFormat(
    dark ? "rail.user.theme.dark" : "rail.user.theme.light",
  );

  const renderNavLeaf = (item: NavLeaf, child: boolean) => {
    const baseTitle = langFormat(item.hintKey ?? item.labelKey);
    // The dot marks recently added workspace modules; fold that meaning into
    // the item's tooltip so it isn't an unexplained mark.
    const title = item.feature
      ? `${baseTitle} · ${langFormat("rail.feature")}`
      : baseTitle;
    return (
      <button
        key={item.id}
        type="button"
        className={`ibf-rail__nav-item${child ? " is-child" : ""}${
          active === item.id ? " is-active" : ""
        }${item.disabled ? " is-disabled" : ""}`}
        title={title}
        aria-label={langFormat(item.labelKey)}
        aria-current={active === item.id ? "page" : undefined}
        disabled={item.disabled}
        onClick={() =>
          item.disabled
            ? undefined
            : history.push(navPaths?.[item.id as RailModule] ?? item.path)
        }
      >
        <Icon icon={item.icon} size={15} />
        <span>{langFormat(item.labelKey)}</span>
        {item.feature ? (
          <span
            className="ibf-rail__nav-dot"
            role="img"
            aria-label={langFormat("rail.feature")}
            title={langFormat("rail.feature")}
          />
        ) : null}
      </button>
    );
  };

  return (
    <aside
      className={`ibf-rail ${effectiveCollapsed ? "is-collapsed" : ""} ${
        compact ? "ibf-rail--compact" : ""
      }`}
    >
      <div className="ibf-rail__brand">
        <RailLogo />
        <span className="ibf-rail__brand-copy">
          <span className="ibf-rail__brand-mark">{APP_NAME}</span>
          <span className="ibf-rail__brand-tag">
            {langFormat("rail.tagline")}
          </span>
        </span>
        {compact ? null : (
          <Button
            minimal
            small
            className="ibf-rail__collapse"
            icon={collapsed ? "chevron-right" : "chevron-left"}
            title={langFormat(collapsed ? "rail.expand" : "rail.collapse")}
            aria-label={langFormat(collapsed ? "rail.expand" : "rail.collapse")}
            onClick={() => setCollapsed((value) => !value)}
          />
        )}
      </div>

      <section
        className="ibf-rail__section ibf-rail__actions-section"
        aria-label={langFormat("rail.quickActions")}
      >
        <div className="ibf-rail__section-label">
          {langFormat("rail.quickActions")}
        </div>
        <div className="ibf-rail__actions">
          <Button
            intent="primary"
            icon="plus"
            fill
            alignText="left"
            title={langFormat("home.start.new.title")}
            aria-label={langFormat("home.start.new.title")}
            onClick={() => history.push("/editor/new")}
          >
            {langFormat("home.start.new.title")}
          </Button>
          <Button
            icon="import"
            fill
            alignText="left"
            title={langFormat("home.start.open.title")}
            aria-label={langFormat("home.start.open.title")}
            onClick={() => history.push("/editor/import")}
          >
            {langFormat("home.start.open.title")}
          </Button>
          <Button
            minimal
            icon="document-open"
            fill
            alignText="left"
            title={langFormat("library.action.example")}
            aria-label={langFormat("library.action.example")}
            onClick={() => history.push("/editor/example")}
          >
            {langFormat("library.action.example")}
          </Button>
        </div>
      </section>

      <nav className="ibf-rail__nav" aria-label={langFormat("rail.workspace")}>
        <div className="ibf-rail__group-label">
          {langFormat("rail.workspace")}
        </div>
        {NAV.map((entry) =>
          isGroup(entry) ? (
            <div key={entry.id} className="ibf-rail__subgroup">
              <div className="ibf-rail__group-label ibf-rail__subgroup-label">
                {langFormat(entry.labelKey)}
              </div>
              {entry.children.map((child) => renderNavLeaf(child, true))}
            </div>
          ) : (
            renderNavLeaf(entry, false)
          ),
        )}
      </nav>

      {children ? <div className="ibf-rail__context">{children}</div> : null}

      <div className="ibf-rail__spacer" />

      <div className="ibf-rail__user">
        <Popover
          boundary="viewport"
          minimal
          popoverClassName="ibf-rail-settings-popover"
          position={Position.RIGHT_BOTTOM}
          content={
            <div
              className="ibf-user-menu"
              role="menu"
              aria-label={langFormat("rail.user.account")}
            >
              <div className="ibf-user-menu__header">
                <span className="ibf-user-menu__avatar">
                  <Icon icon="user" size={15} />
                </span>
                <span className="ibf-user-menu__identity">
                  <strong>{langFormat("rail.user.account")}</strong>
                  <span>
                    {languageLabel} · {themeLabel}
                  </span>
                </span>
              </div>

              <button
                type="button"
                className="ibf-user-menu__item"
                role="menuitem"
                onClick={() => history.push("/license")}
              >
                <span className="ibf-user-menu__icon">
                  <Icon icon="key" size={15} />
                </span>
                <span className="ibf-user-menu__copy">
                  <strong>{langFormat("userLicense.menu")}</strong>
                  <span>{langFormat(licenseStatusKey(license.status))}</span>
                </span>
              </button>

              <div className="ibf-user-menu__section">
                <button
                  type="button"
                  className="ibf-user-menu__item"
                  role="menuitem"
                  onClick={toggleLang}
                >
                  <span className="ibf-user-menu__icon">
                    <Icon icon="translate" size={15} />
                  </span>
                  <span className="ibf-user-menu__copy">
                    <strong>{langFormat("rail.user.language")}</strong>
                    <span>{languageLabel}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="ibf-user-menu__item"
                  role="menuitem"
                  onClick={toggleTheme}
                >
                  <span className="ibf-user-menu__icon">
                    <Icon icon={dark ? "flash" : "moon"} size={15} />
                  </span>
                  <span className="ibf-user-menu__copy">
                    <strong>{langFormat("rail.user.theme")}</strong>
                    <span>{themeLabel}</span>
                  </span>
                </button>
              </div>

              {menuItems ? (
                <div className="ibf-user-menu__section">
                  <div className="ibf-user-menu__section-label">
                    {langFormat("rail.user.library")}
                  </div>
                  <Menu className="ibf-user-menu__maintenance">
                    {menuItems}
                  </Menu>
                </div>
              ) : null}

              <button
                type="button"
                className="ibf-user-menu__about"
                onClick={() => setAboutOpen(true)}
              >
                <span className="ibf-user-menu__icon">
                  <Icon icon="info-sign" size={15} />
                </span>
                <span>{langFormat("rail.user.about")}</span>
                <strong>v0.1</strong>
              </button>
            </div>
          }
          target={
            <button
              type="button"
              className="ibf-rail__user-button"
              aria-label={langFormat("rail.user.account")}
            >
              <span className="ibf-rail__user-avatar">
                <Icon icon="user" size={14} />
              </span>
              <span className="ibf-rail__user-copy">
                <strong>{langFormat("rail.user.account")}</strong>
                <span>{languageLabel}</span>
              </span>
              <Icon icon="chevron-up" size={14} />
            </button>
          }
        />
      </div>

      <AboutDialog isOpen={aboutOpen} onClose={() => setAboutOpen(false)} />
    </aside>
  );
};

export default SideRail;
