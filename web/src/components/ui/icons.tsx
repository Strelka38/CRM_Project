/*
 * Единственный набор иконок CRM — Tabler (outline). Импортировать только
 * отсюда, не из @tabler/icons-react напрямую и не рисовать <svg> руками:
 * так у всех иконок один размер по умолчанию и одна толщина линии.
 *
 * Размеры: 16 — в кнопках и строках (по умолчанию), 14 — в плотных таблицах,
 * 20 — пустые состояния и крупные кнопки, 22 — нижнее меню телефона.
 */
import type { ComponentType } from "react";
import {
  IconAlertCircle as TablerAlertCircle,
  IconAlertTriangle as TablerAlertTriangle,
  IconArchive as TablerArchive,
  IconArrowBackUp as TablerArrowBackUp,
  IconArrowDown as TablerArrowDown,
  IconArrowLeft as TablerArrowLeft,
  IconArrowRight as TablerArrowRight,
  IconArrowsMaximize as TablerArrowsMaximize,
  IconArrowsMinimize as TablerArrowsMinimize,
  IconArrowsSort as TablerArrowsSort,
  IconArrowUp as TablerArrowUp,
  IconBan as TablerBan,
  IconBell as TablerBell,
  IconBox as TablerBox,
  IconBriefcase as TablerBriefcase,
  IconBuilding as TablerBuilding,
  IconCalculator as TablerCalculator,
  IconCalendar as TablerCalendar,
  IconCaretDownFilled as TablerCaretDownFilled,
  IconCaretUpFilled as TablerCaretUpFilled,
  IconCash as TablerCash,
  IconCategory as TablerCategory,
  IconCheck as TablerCheck,
  IconChevronDown as TablerChevronDown,
  IconChevronLeft as TablerChevronLeft,
  IconChevronRight as TablerChevronRight,
  IconChevronUp as TablerChevronUp,
  IconCircleCheck as TablerCircleCheck,
  IconCircleX as TablerCircleX,
  IconClipboard as TablerClipboard,
  IconClipboardCheck as TablerClipboardCheck,
  IconClipboardList as TablerClipboardList,
  IconClipboardText as TablerClipboardText,
  IconClock as TablerClock,
  IconColumns3 as TablerColumns3,
  IconComponents as TablerComponents,
  IconCopy as TablerCopy,
  IconCurrencyRubel as TablerCurrencyRubel,
  IconDatabase as TablerDatabase,
  IconDeviceFloppy as TablerDeviceFloppy,
  IconDeviceMobile as TablerDeviceMobile,
  IconDots as TablerDots,
  IconDotsVertical as TablerDotsVertical,
  IconDownload as TablerDownload,
  IconExternalLink as TablerExternalLink,
  IconEye as TablerEye,
  IconEyeOff as TablerEyeOff,
  IconFile as TablerFile,
  IconFileExport as TablerFileExport,
  IconFileImport as TablerFileImport,
  IconFilePlus as TablerFilePlus,
  IconFileSpreadsheet as TablerFileSpreadsheet,
  IconFileText as TablerFileText,
  IconFilter as TablerFilter,
  IconFolder as TablerFolder,
  IconFolderOpen as TablerFolderOpen,
  IconFolderPlus as TablerFolderPlus,
  IconGripVertical as TablerGripVertical,
  IconHistory as TablerHistory,
  IconId as TablerId,
  IconInbox as TablerInbox,
  IconInfoCircle as TablerInfoCircle,
  IconInfoSquareRounded as TablerInfoSquareRounded,
  IconKey as TablerKey,
  IconLayoutGrid as TablerLayoutGrid,
  IconLayoutSidebar as TablerLayoutSidebar,
  IconLayoutSidebarRight as TablerLayoutSidebarRight,
  IconLink as TablerLink,
  IconList as TablerList,
  IconLock as TablerLock,
  IconLockOpen as TablerLockOpen,
  IconLogout as TablerLogout,
  IconMail as TablerMail,
  IconMapPin as TablerMapPin,
  IconMenu2 as TablerMenu2,
  IconMessageCircle as TablerMessageCircle,
  IconMessages as TablerMessages,
  IconMinus as TablerMinus,
  IconMoon as TablerMoon,
  IconNotes as TablerNotes,
  IconPackage as TablerPackage,
  IconPaperclip as TablerPaperclip,
  IconPencil as TablerPencil,
  IconPhone as TablerPhone,
  IconPhoto as TablerPhoto,
  IconPin as TablerPin,
  IconPlug as TablerPlug,
  IconPlus as TablerPlus,
  IconPointFilled as TablerPointFilled,
  IconPrinter as TablerPrinter,
  IconQrcode as TablerQrcode,
  IconReceipt as TablerReceipt,
  IconRefresh as TablerRefresh,
  IconRestore as TablerRestore,
  IconScan as TablerScan,
  IconScissors as TablerScissors,
  IconSearch as TablerSearch,
  IconSelector as TablerSelector,
  IconSend as TablerSend,
  IconSend2 as TablerSend2,
  IconSettings as TablerSettings,
  IconStack2 as TablerStack2,
  IconSun as TablerSun,
  IconTag as TablerTag,
  IconTemplate as TablerTemplate,
  IconTool as TablerTool,
  IconTrash as TablerTrash,
  IconTruck as TablerTruck,
  IconUpload as TablerUpload,
  IconUser as TablerUser,
  IconUserCircle as TablerUserCircle,
  IconUserPlus as TablerUserPlus,
  IconUsers as TablerUsers,
  IconWallet as TablerWallet,
  IconX as TablerX,
  type IconProps as TablerIconProps,
} from "@tabler/icons-react";

export const ICON_SIZE = { sm: 14, md: 16, lg: 20, bar: 22 } as const;
export const ICON_STROKE = 1.75;

export type IconProps = Omit<TablerIconProps, "ref">;
export type AppIcon = ComponentType<IconProps>;

function standard(Base: ComponentType<TablerIconProps>, name: string): AppIcon {
  function Icon({ size = ICON_SIZE.md, stroke = ICON_STROKE, ...props }: IconProps) {
    const labelled = Boolean(props["aria-label"] || props["aria-labelledby"]);
    return (
      <Base
        size={size}
        stroke={stroke}
        aria-hidden={labelled ? undefined : true}
        focusable={false}
        {...props}
      />
    );
  }
  Icon.displayName = name;
  return Icon;
}

export const IconAlertCircle = standard(TablerAlertCircle, "IconAlertCircle");
export const IconAlertTriangle = standard(TablerAlertTriangle, "IconAlertTriangle");
export const IconArchive = standard(TablerArchive, "IconArchive");
export const IconArrowBackUp = standard(TablerArrowBackUp, "IconArrowBackUp");
export const IconArrowDown = standard(TablerArrowDown, "IconArrowDown");
export const IconArrowLeft = standard(TablerArrowLeft, "IconArrowLeft");
export const IconArrowRight = standard(TablerArrowRight, "IconArrowRight");
export const IconArrowsMaximize = standard(TablerArrowsMaximize, "IconArrowsMaximize");
export const IconArrowsMinimize = standard(TablerArrowsMinimize, "IconArrowsMinimize");
export const IconArrowsSort = standard(TablerArrowsSort, "IconArrowsSort");
export const IconArrowUp = standard(TablerArrowUp, "IconArrowUp");
export const IconBan = standard(TablerBan, "IconBan");
export const IconBell = standard(TablerBell, "IconBell");
export const IconBox = standard(TablerBox, "IconBox");
export const IconBriefcase = standard(TablerBriefcase, "IconBriefcase");
export const IconBuilding = standard(TablerBuilding, "IconBuilding");
export const IconCalculator = standard(TablerCalculator, "IconCalculator");
export const IconCalendar = standard(TablerCalendar, "IconCalendar");
export const IconCaretDownFilled = standard(TablerCaretDownFilled, "IconCaretDownFilled");
export const IconCaretUpFilled = standard(TablerCaretUpFilled, "IconCaretUpFilled");
export const IconCash = standard(TablerCash, "IconCash");
export const IconCategory = standard(TablerCategory, "IconCategory");
export const IconCheck = standard(TablerCheck, "IconCheck");
export const IconChevronDown = standard(TablerChevronDown, "IconChevronDown");
export const IconChevronLeft = standard(TablerChevronLeft, "IconChevronLeft");
export const IconChevronRight = standard(TablerChevronRight, "IconChevronRight");
export const IconChevronUp = standard(TablerChevronUp, "IconChevronUp");
export const IconCircleCheck = standard(TablerCircleCheck, "IconCircleCheck");
export const IconCircleX = standard(TablerCircleX, "IconCircleX");
export const IconClipboard = standard(TablerClipboard, "IconClipboard");
export const IconClipboardCheck = standard(TablerClipboardCheck, "IconClipboardCheck");
export const IconClipboardList = standard(TablerClipboardList, "IconClipboardList");
export const IconClipboardText = standard(TablerClipboardText, "IconClipboardText");
export const IconClock = standard(TablerClock, "IconClock");
export const IconColumns3 = standard(TablerColumns3, "IconColumns3");
export const IconComponents = standard(TablerComponents, "IconComponents");
export const IconCopy = standard(TablerCopy, "IconCopy");
export const IconCurrencyRubel = standard(TablerCurrencyRubel, "IconCurrencyRubel");
export const IconDatabase = standard(TablerDatabase, "IconDatabase");
export const IconDeviceFloppy = standard(TablerDeviceFloppy, "IconDeviceFloppy");
export const IconDeviceMobile = standard(TablerDeviceMobile, "IconDeviceMobile");
export const IconDots = standard(TablerDots, "IconDots");
export const IconDotsVertical = standard(TablerDotsVertical, "IconDotsVertical");
export const IconDownload = standard(TablerDownload, "IconDownload");
export const IconExternalLink = standard(TablerExternalLink, "IconExternalLink");
export const IconEye = standard(TablerEye, "IconEye");
export const IconEyeOff = standard(TablerEyeOff, "IconEyeOff");
export const IconFile = standard(TablerFile, "IconFile");
export const IconFileExport = standard(TablerFileExport, "IconFileExport");
export const IconFileImport = standard(TablerFileImport, "IconFileImport");
export const IconFilePlus = standard(TablerFilePlus, "IconFilePlus");
export const IconFileSpreadsheet = standard(TablerFileSpreadsheet, "IconFileSpreadsheet");
export const IconFileText = standard(TablerFileText, "IconFileText");
export const IconFilter = standard(TablerFilter, "IconFilter");
export const IconFolder = standard(TablerFolder, "IconFolder");
export const IconFolderOpen = standard(TablerFolderOpen, "IconFolderOpen");
export const IconFolderPlus = standard(TablerFolderPlus, "IconFolderPlus");
export const IconGripVertical = standard(TablerGripVertical, "IconGripVertical");
export const IconHistory = standard(TablerHistory, "IconHistory");
export const IconId = standard(TablerId, "IconId");
export const IconInbox = standard(TablerInbox, "IconInbox");
export const IconInfoCircle = standard(TablerInfoCircle, "IconInfoCircle");
export const IconInfoSquareRounded = standard(TablerInfoSquareRounded, "IconInfoSquareRounded");
export const IconKey = standard(TablerKey, "IconKey");
export const IconLayoutGrid = standard(TablerLayoutGrid, "IconLayoutGrid");
export const IconLayoutSidebar = standard(TablerLayoutSidebar, "IconLayoutSidebar");
export const IconLayoutSidebarRight = standard(TablerLayoutSidebarRight, "IconLayoutSidebarRight");
export const IconLink = standard(TablerLink, "IconLink");
export const IconList = standard(TablerList, "IconList");
export const IconLock = standard(TablerLock, "IconLock");
export const IconLockOpen = standard(TablerLockOpen, "IconLockOpen");
export const IconLogout = standard(TablerLogout, "IconLogout");
export const IconMail = standard(TablerMail, "IconMail");
export const IconMapPin = standard(TablerMapPin, "IconMapPin");
export const IconMenu = standard(TablerMenu2, "IconMenu");
export const IconMessageCircle = standard(TablerMessageCircle, "IconMessageCircle");
export const IconMessages = standard(TablerMessages, "IconMessages");
export const IconMinus = standard(TablerMinus, "IconMinus");
export const IconMoon = standard(TablerMoon, "IconMoon");
export const IconNotes = standard(TablerNotes, "IconNotes");
export const IconPackage = standard(TablerPackage, "IconPackage");
export const IconPaperclip = standard(TablerPaperclip, "IconPaperclip");
export const IconPencil = standard(TablerPencil, "IconPencil");
export const IconPhone = standard(TablerPhone, "IconPhone");
export const IconPhoto = standard(TablerPhoto, "IconPhoto");
export const IconPin = standard(TablerPin, "IconPin");
export const IconPlug = standard(TablerPlug, "IconPlug");
export const IconPlus = standard(TablerPlus, "IconPlus");
export const IconPointFilled = standard(TablerPointFilled, "IconPointFilled");
export const IconPrinter = standard(TablerPrinter, "IconPrinter");
export const IconQrcode = standard(TablerQrcode, "IconQrcode");
export const IconReceipt = standard(TablerReceipt, "IconReceipt");
export const IconRefresh = standard(TablerRefresh, "IconRefresh");
export const IconRestore = standard(TablerRestore, "IconRestore");
export const IconScan = standard(TablerScan, "IconScan");
export const IconScissors = standard(TablerScissors, "IconScissors");
export const IconSearch = standard(TablerSearch, "IconSearch");
export const IconSelector = standard(TablerSelector, "IconSelector");
export const IconSend = standard(TablerSend, "IconSend");
export const IconSend2 = standard(TablerSend2, "IconSend2");
export const IconSettings = standard(TablerSettings, "IconSettings");
export const IconStack = standard(TablerStack2, "IconStack");
export const IconSun = standard(TablerSun, "IconSun");
export const IconTag = standard(TablerTag, "IconTag");
export const IconTemplate = standard(TablerTemplate, "IconTemplate");
export const IconTool = standard(TablerTool, "IconTool");
export const IconTrash = standard(TablerTrash, "IconTrash");
export const IconTruck = standard(TablerTruck, "IconTruck");
export const IconUpload = standard(TablerUpload, "IconUpload");
export const IconUser = standard(TablerUser, "IconUser");
export const IconUserCircle = standard(TablerUserCircle, "IconUserCircle");
export const IconUserPlus = standard(TablerUserPlus, "IconUserPlus");
export const IconUsers = standard(TablerUsers, "IconUsers");
export const IconWallet = standard(TablerWallet, "IconWallet");
export const IconX = standard(TablerX, "IconX");
