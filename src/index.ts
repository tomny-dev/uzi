"use client";

import "./theme/theme.css";

// Primitives
export type { ButtonProps, ButtonVariant, ButtonSize } from "./components/button/Button";
export { Button } from "./components/button/Button";

export type { AvatarProps, AvatarSize } from "./components/avatar/Avatar";
export { Avatar, AvatarFallback, AvatarImage } from "./components/avatar/Avatar";

export type { CardProps, CardPadding, CardTone } from "./components/card/Card";
export { Card } from "./components/card/Card";

export type {
  SurfaceLevel,
  SurfacePadding,
  SurfaceProps,
  SurfaceRadius,
} from "./components/surface/Surface";
export { Surface } from "./components/surface/Surface";

export type { PillProps, PillSize, PillTone } from "./components/pill/Pill";
export { Pill } from "./components/pill/Pill";

// Overlays
export type { ModalOverlayProps, ModalProps, ModalSize } from "./components/modal/Modal";
export { Modal, ModalOverlay } from "./components/modal/Modal";

// Feedback
export { useClipboard, type ClipboardStatus } from "./hooks/useClipboard";
export type { AlertProps, AlertTone } from "./components/alert/Alert";
export { Alert } from "./components/alert/Alert";

export { ToastProvider, useToast } from "./components/toast/ToastContext";
export type {
  Toast,
  ToastConfig,
  ToastContextValue,
  ToastOptions,
  ToastPosition,
  ToastType,
} from "./components/toast/types";

// Search suggestions (applications own their search data and navigation)
export type { SearchAutocompleteProps, SearchSuggestion } from "./components/search-autocomplete/SearchAutocomplete";
export { SearchAutocomplete } from "./components/search-autocomplete/SearchAutocomplete";

// Inputs
export type { InputProps } from "./components/input/Input";
export { Input } from "./components/input/Input";

export type { LabelProps } from "./components/label/Label";
export { Label } from "./components/label/Label";

export type { CheckboxProps } from "./components/checkbox/Checkbox";
export { Checkbox } from "./components/checkbox/Checkbox";

export type { MultiSelectProps, MultiSelectOption } from "./components/multi-select/MultiSelect";
export { MultiSelect } from "./components/multi-select/MultiSelect";

export type { DropdownProps, DropdownOption } from "./components/dropdown/Dropdown";
export { Dropdown } from "./components/dropdown/Dropdown";

export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./components/dropdown-menu/DropdownMenu";

// Layout
export type { AppShellProps } from "./components/app-shell/AppShell";
export { AppShell } from "./components/app-shell/AppShell";

export type { SidebarNavItem, SidebarNavProps, SidebarNavSection } from "./components/sidebar-nav/SidebarNav";
export { SidebarNav } from "./components/sidebar-nav/SidebarNav";

export type { TopBarProps } from "./components/top-bar/TopBar";
export { TopBar } from "./components/top-bar/TopBar";

export type { PageContainerProps, PageContainerWidth } from "./components/page-container/PageContainer";
export { PageContainer } from "./components/page-container/PageContainer";

export type { PageHeaderHeadingLevel, PageHeaderProps } from "./components/page-header/PageHeader";
export { PageHeader } from "./components/page-header/PageHeader";

export type { SectionHeaderHeadingLevel, SectionHeaderProps } from "./components/section-header/SectionHeader";
export { SectionHeader } from "./components/section-header/SectionHeader";

export type {
  EmptyStateHeadingLevel,
  EmptyStateProps,
  EmptyStateSize,
} from "./components/empty-state/EmptyState";
export { EmptyState } from "./components/empty-state/EmptyState";

export type {
  InlineAlign,
  InlineJustify,
  InlineProps,
  LayoutGap,
  StackProps,
} from "./components/layout-primitives/LayoutPrimitives";
export { Inline, Stack } from "./components/layout-primitives/LayoutPrimitives";

export type { StatGroupProps, StatProps } from "./components/stat/Stat";
export { Stat, StatGroup } from "./components/stat/Stat";

export type { ToolbarDensity, ToolbarGroupProps, ToolbarProps } from "./components/toolbar/Toolbar";
export { Toolbar, ToolbarGroup } from "./components/toolbar/Toolbar";

export type { FilterBarProps, FilterChipsProps, FilterChip, FilterPopoverProps } from "./components/filter-workspace/FilterWorkspace";
export { FilterBar, FilterChips, FilterPopover } from "./components/filter-workspace/FilterWorkspace";

export type { ThemeToggleButtonProps } from "./components/theme-toggle-button/ThemeToggleButton";
export { ThemeToggleButton } from "./components/theme-toggle-button/ThemeToggleButton";

// Theme
export type { UziAccent, UziResolvedTheme, UziTheme } from "./theme/ThemeProvider";
export { ThemeProvider, useTheme } from "./theme/ThemeProvider";

// Utils
export { cx } from "./utils/cx";

// Feedback / display
export type { SkeletonProps } from "./components/skeleton/Skeleton";
export { Skeleton } from "./components/skeleton/Skeleton";

export type { ProgressProps, ProgressTone } from "./components/progress/Progress";
export { Progress } from "./components/progress/Progress";

// Inputs
export type { SelectProps, SelectOption } from "./components/select/Select";
export { Select } from "./components/select/Select";

export type { SegmentedToggleProps, SegmentedToggleOption } from "./components/segmented-toggle/SegmentedToggle";
export { SegmentedToggle } from "./components/segmented-toggle/SegmentedToggle";

// Complete authentication experience (application owns the API and sessions)
export type { AuthPageProps, AuthCredentials, AuthAdditionalField, AuthIdentifierOptions, AuthProviderAction } from "./components/auth-page/AuthPage";
export { AuthPage } from "./components/auth-page/AuthPage";

// Shared authentication UI primitives
export type { AuthFormProps, AuthFieldProps, AuthMode, AuthModeSwitchProps } from "./components/auth-form/AuthForm";
export { AuthForm, AuthField, AuthModeSwitch } from "./components/auth-form/AuthForm";

// Templates
export type { AuthCardProps } from "./components/auth-card/AuthCard";
export { AuthCard } from "./components/auth-card/AuthCard";

// Auth page templates — fully baked, zero wiring needed
export type {
  SignInPageProps,
  SignUpPageProps,
  ForgotPasswordPageProps,
  ResetPasswordPageProps,
} from "./components/auth-pages/AuthPages";
export { SignInPage, SignUpPage, ForgotPasswordPage, ResetPasswordPage } from "./components/auth-pages/AuthPages";

// Account session UI (application owns session data and revocation calls)
export type { AuthSessionSummary, AuthSessionsPanelProps } from "./components/auth-sessions/AuthSessionsPanel";
export { AuthSessionsPanel } from "./components/auth-sessions/AuthSessionsPanel";

// DataTable — sortable, paginated, selectable data table template
export type {
  Column,
  DataTableProps,
  DataTableRowAction,
  SortDirection,
} from "./components/data-table/DataTable";
export { DataTable } from "./components/data-table/DataTable";

// SettingsPage — settings layout with sections, danger zone, and sticky footer
export type {
  SettingsPageProps,
  SettingsSection,
} from "./components/settings-page/SettingsPage";
export { SettingsPage } from "./components/settings-page/SettingsPage";

// ErrorPage — generic error page with NotFoundPage and MaintenancePage variants
export type { ErrorPageProps } from "./components/error-page/ErrorPage";
export { ErrorPage, NotFoundPage, MaintenancePage } from "./components/error-page/ErrorPage";

// EmptyStatePage — card-based empty state template with variants (noData, noConnection, noPermissions)
export type { EmptyStatePageProps, EmptyStatePageVariant } from "./components/empty-state-page/EmptyStatePage";
export { EmptyStatePage } from "./components/empty-state-page/EmptyStatePage";

// AIChat — unified AI chat component using @assistant-ui/react + @assistant-ui/ai-sdk
export type {
  AIChatProps,
  AIChatMessage,
  AIChatViewProps,
  AIChatAttachmentOptions,
  AIChatSelectedAttachment,
  AIChatAttachmentPreviewProps,
  AIChatHistoryAdapter,
  AIChatToolApprovalHandler,
  AIChatToolRendererProps,
  AIChatComponents,
  AIChatMessageRendererProps,
  AIChatReasoningRendererProps,
  AIChatSource,
  AIChatSourceRendererProps,
  AIChatDataRendererProps,
  AIChatErrorRendererProps,
} from "./components/ai-chat/AIChat";
export { AIChat, AIChatView, AIChatMessageBubble, AIChatAttachmentPreview } from "./components/ai-chat/AIChat";
export type { AIChatMessageBubbleProps } from "./components/ai-chat/AIChat";
export { AIChatDock } from "./components/ai-chat/AIChatDock";
export type { AIChatDockProps } from "./components/ai-chat/AIChatDock";

export { SpeedDial } from "./components/speed-dial/SpeedDial";
export type { SpeedDialAction, SpeedDialProps } from "./components/speed-dial/SpeedDial";
export { FloatingActionStack, FloatingActionButton } from "./components/floating-action-stack/FloatingActionStack";
export type { FloatingActionStackProps, FloatingActionButtonProps } from "./components/floating-action-stack/FloatingActionStack";

export type { AuthEmailActionPageProps } from "./components/auth-email-action/AuthEmailActionPage";
export { AuthEmailActionPage } from "./components/auth-email-action/AuthEmailActionPage";

export { AccountMenu, type AccountMenuProps } from "./components/account-menu/AccountMenu";
export { MarketingLayout, MarketingContainer } from "./components/marketing-layout/MarketingLayout";
export { useChatLauncher } from "./hooks/useChatLauncher";
