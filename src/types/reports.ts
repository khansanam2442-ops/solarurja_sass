import {
  REPORT_CATALOG,
  ReportGroup,
  ReportId,
  ReportStatusOption
} from '../../shared/reportCatalog';

export type ReportCategory = ReportId;

export interface ReportFilterState {
  fromDate: string;
  toDate: string;
  name: string;
  status: string;
  warehouseId?: string;
}

export interface ReportCategoryMeta {
  id: ReportCategory;
  label: string;
  shortLabel: string;
  group: ReportGroup;
  description: string;
  nameFilterLabel: string;
  nameFilterPlaceholder: string;
  statusOptions: ReportStatusOption[];
}

export const REPORT_CATEGORIES: ReportCategoryMeta[] = REPORT_CATALOG.map((item) => ({
  id: item.id,
  label: item.label,
  shortLabel: item.shortLabel,
  group: item.group,
  description: item.description,
  nameFilterLabel: item.nameFilterLabel,
  nameFilterPlaceholder: item.nameFilterPlaceholder,
  statusOptions: item.statusOptions
}));
