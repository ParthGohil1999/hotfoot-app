export type WeatherConditionCode =
  | 'clear'
  | 'partly-cloudy'
  | 'cloudy'
  | 'overcast'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy-rain'
  | 'thunderstorm'
  | 'snow'
  | 'sleet'
  | 'hail'
  | 'windy';

export type WeatherData = {
  location: { name: string };
  units: { temperature: 'celsius' | 'fahrenheit' };
  current: {
    temperature: number;
    tempMin: number;
    tempMax: number;
    conditionCode: WeatherConditionCode;
    windSpeed?: number;
  };
  forecast?: { label: string; tempMin: number; tempMax: number; conditionCode: WeatherConditionCode }[];
  time?: { localTimeOfDay?: number };
  source?: 'gps' | 'ip' | 'named';
};

export type GeoMapData = {
  title?: string;
  markers: { id: string; lat: number; lng: number; label?: string }[];
};

export type CarouselItem = {
  id: string;
  name: string;
  subtitle?: string;
  image?: string;
  href?: string;
};

export type ItemCarouselData = {
  title?: string;
  items: CarouselItem[];
};

export type TableColumn = { key: string; label: string; align?: 'left' | 'right' };
export type DataTableData = {
  title?: string;
  columns: TableColumn[];
  data: Record<string, string | number>[];
};

export type CitationItem = {
  id: string;
  href: string;
  title: string;
  snippet?: string;
  domain?: string;
};

export type CitationData = {
  variant?: 'default' | 'stacked';
  items: CitationItem[];
};

export type LinkPreviewData = {
  href: string;
  title?: string;
  description?: string;
  domain?: string;
};

export type PlanTodo = {
  id: string;
  label: string;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  description?: string;
};

export type PlanData = {
  title: string;
  description?: string;
  todos: PlanTodo[];
  outcome?: 'approved';
};

export type QuestionOption = { id: string; label: string; description?: string; value?: string };

export type QuestionFlowData = {
  title: string;
  description?: string;
  options: QuestionOption[];
  selectionMode?: 'single' | 'multi';
  choice?: { title: string; summary: { label: string; value: string }[] };
};

export type CodeBlockData = {
  code: string;
  language?: string;
  filename?: string;
};

export type TerminalData = {
  command: string;
  stdout?: string;
  cwd?: string;
  exitCode?: number;
};

export type MessageDraftData = {
  channel: 'email';
  subject: string;
  to: string[];
  body: string;
  outcome?: 'sent' | 'cancelled';
};

export type StatsData = {
  label: string;
  value: string;
  hint?: string;
};

export type OptionListData = {
  title: string;
  description?: string;
  options: QuestionOption[];
  choice?: string;
  allowCustom?: boolean;
  param?: string;
  toolId?: string;
};

export type LiveEnvelope = {
  v: 1;
  text: string;
  fx?: { amount: number; from: string; to: string; value: number; date?: string };
  quotes?: { symbol: string; name?: string; price: number; currency: string; change?: number; changePct?: number }[];
  hits?: { id: string; title: string; href?: string; snippet?: string; domain?: string }[];
};

export type WidgetPayload =
  | { kind: 'weather'; id: string; data: WeatherData }
  | { kind: 'geoMap'; id: string; data: GeoMapData }
  | { kind: 'itemCarousel'; id: string; data: ItemCarouselData }
  | { kind: 'dataTable'; id: string; data: DataTableData }
  | { kind: 'citation'; id: string; data: CitationData }
  | { kind: 'linkPreview'; id: string; data: LinkPreviewData }
  | { kind: 'plan'; id: string; data: PlanData }
  | { kind: 'questionFlow'; id: string; data: QuestionFlowData }
  | { kind: 'codeBlock'; id: string; data: CodeBlockData }
  | { kind: 'terminal'; id: string; data: TerminalData }
  | { kind: 'messageDraft'; id: string; data: MessageDraftData }
  | { kind: 'stats'; id: string; data: StatsData }
  | { kind: 'optionList'; id: string; data: OptionListData };

export type WidgetKind = WidgetPayload['kind'];

export type WidgetAction = {
  kind: WidgetKind;
  id: string;
  action: string;
  extra?: Record<string, unknown>;
};
