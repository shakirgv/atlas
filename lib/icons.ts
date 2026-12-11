import { tr } from "@/lib/i18n";
import {
  BedDouble,
  Bike,
  BookUser,
  Building2,
  Bus,
  CarFront,
  Circle,
  Coffee,
  Compass,
  FileText,
  Footprints,
  Hotel,
  IdCard,
  Landmark,
  Library,
  type LucideIcon,
  Martini,
  Mountain,
  Package,
  Percent,
  Plane,
  Receipt,
  Sailboat,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Stamp,
  Sun,
  Syringe,
  Tent,
  Ticket,
  TrainFront,
  UtensilsCrossed,
  Wallet,
  GraduationCap,
  House,
  Mail,
  School,
} from "lucide-react";
import type { BookingType, DocumentType, ExpenseCategory, PlaceCategory, StopType } from "@/lib/types";

export const PLACE_CATEGORY_META: Record<PlaceCategory, { label: string; icon: LucideIcon; color: string }> = {
  sight: { get label() { return tr("enums.placeCategory.sight"); }, icon: Landmark, color: "#E8532F" },
  museum: { get label() { return tr("enums.placeCategory.museum"); }, icon: Library, color: "#7C8DB5" },
  food: { get label() { return tr("enums.placeCategory.food"); }, icon: UtensilsCrossed, color: "#D9822B" },
  cafe: { get label() { return tr("enums.placeCategory.cafe"); }, icon: Coffee, color: "#8A6E4B" },
  nightlife: { get label() { return tr("enums.placeCategory.nightlife"); }, icon: Martini, color: "#9B5DE5" },
  nature: { get label() { return tr("enums.placeCategory.nature"); }, icon: Mountain, color: "#0E7C7B" },
  shopping: { get label() { return tr("enums.placeCategory.shopping"); }, icon: ShoppingBag, color: "#C46A9A" },
  activity: { get label() { return tr("enums.placeCategory.activity"); }, icon: Sparkles, color: "#F2A93B" },
  stay: { get label() { return tr("enums.placeCategory.stay"); }, icon: BedDouble, color: "#5A6B8C" },
  transport: { get label() { return tr("enums.placeCategory.transport"); }, icon: TrainFront, color: "#4B7BA8" },
  other: { get label() { return tr("common.other"); }, icon: Circle, color: "#9AA0A8" },
};

export const STOP_TYPE_META: Record<StopType, { label: string; icon: LucideIcon; color: string }> = {
  activity: { get label() { return tr("enums.placeCategory.activity"); }, icon: Footprints, color: "var(--accent)" },
  food: { get label() { return tr("enums.placeCategory.food"); }, icon: UtensilsCrossed, color: "#D9822B" },
  transport: { get label() { return tr("enums.placeCategory.transport"); }, icon: TrainFront, color: "#4B7BA8" },
  stay: { get label() { return tr("enums.placeCategory.stay"); }, icon: BedDouble, color: "#5A6B8C" },
  free: { get label() { return tr("enums.stopType.free"); }, icon: Sun, color: "var(--visited)" },
};

export const EXPENSE_CATEGORY_ICON: Record<ExpenseCategory, LucideIcon> = {
  flights: Plane,
  accommodation: BedDouble,
  food: UtensilsCrossed,
  transport: TrainFront,
  activities: Ticket,
  shopping: ShoppingBag,
  visa: Stamp,
  insurance: ShieldCheck,
  fees: Percent,
  other: Wallet,
};

export const DOCUMENT_TYPE_META: Record<DocumentType, { label: string; icon: LucideIcon }> = {
  passport: { get label() { return tr("enums.documentType.passport"); }, icon: BookUser },
  id: { get label() { return tr("enums.documentType.id"); }, icon: IdCard },
  visa: { get label() { return tr("enums.expenseCategory.visa"); }, icon: Stamp },
  ticket: { get label() { return tr("enums.documentType.ticket"); }, icon: Ticket },
  accommodation: { get label() { return tr("enums.expenseCategory.accommodation"); }, icon: Hotel },
  insurance: { get label() { return tr("enums.expenseCategory.insurance"); }, icon: ShieldCheck },
  vaccination: { get label() { return tr("enums.documentType.vaccination"); }, icon: Syringe },
  driving_licence: { get label() { return tr("enums.documentType.driving_licence"); }, icon: CarFront },
  residence_permit: { get label() { return tr("enums.documentType.residence_permit"); }, icon: House },
  student_id: { get label() { return tr("enums.documentType.student_id"); }, icon: GraduationCap },
  bank_statement: { get label() { return tr("enums.documentType.bank_statement"); }, icon: Landmark },
  invitation_letter: { get label() { return tr("enums.documentType.invitation_letter"); }, icon: Mail },
  admission_letter: { get label() { return tr("enums.documentType.admission_letter"); }, icon: School },
  other: { get label() { return tr("common.other"); }, icon: FileText },
};

export const BOOKING_TYPE_META: Record<BookingType, { label: string; icon: LucideIcon }> = {
  flight: { get label() { return tr("enums.bookingType.flight"); }, icon: Plane },
  train: { get label() { return tr("enums.bookingType.train"); }, icon: TrainFront },
  bus: { get label() { return tr("enums.bookingType.bus"); }, icon: Bus },
  ferry: { get label() { return tr("enums.bookingType.ferry"); }, icon: Sailboat },
  car: { get label() { return tr("enums.bookingType.car"); }, icon: CarFront },
  hotel: { get label() { return tr("enums.bookingType.hotel"); }, icon: Hotel },
  hostel: { get label() { return tr("enums.bookingType.hostel"); }, icon: Tent },
  apartment: { get label() { return tr("enums.bookingType.apartment"); }, icon: Building2 },
  tour: { get label() { return tr("enums.bookingType.tour"); }, icon: Compass },
  other: { get label() { return tr("common.other"); }, icon: Package },
};

export { Receipt, Bike };
