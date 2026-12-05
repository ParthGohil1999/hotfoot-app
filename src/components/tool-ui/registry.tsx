import { CitationWidget } from '@/components/tool-ui/citation';
import { CodeBlockWidget } from '@/components/tool-ui/code-block';
import { DataTableWidget } from '@/components/tool-ui/data-table';
import { GeoMapWidget } from '@/components/tool-ui/geo-map';
import { ItemCarouselWidget } from '@/components/tool-ui/item-carousel';
import { LinkPreviewWidget } from '@/components/tool-ui/link-preview';
import { MessageDraftWidget } from '@/components/tool-ui/message-draft';
import { OptionListWidget } from '@/components/tool-ui/option-list';
import { PlanWidget } from '@/components/tool-ui/plan';
import { QuestionFlowWidget } from '@/components/tool-ui/question-flow';
import { StatsWidget } from '@/components/tool-ui/stats';
import { TerminalWidget } from '@/components/tool-ui/terminal';
import { WeatherWidget } from '@/components/tool-ui/weather';
import type { WidgetAction, WidgetPayload } from '@/lib/widgets/kinds';

export function renderWidget(w: WidgetPayload, onAction?: (a: WidgetAction) => void) {
  switch (w.kind) {
    case 'weather':
      return <WeatherWidget data={w.data} />;
    case 'geoMap':
      return <GeoMapWidget data={w.data} />;
    case 'itemCarousel':
      return <ItemCarouselWidget data={w.data} />;
    case 'dataTable':
      return <DataTableWidget data={w.data} />;
    case 'citation':
      return <CitationWidget data={w.data} />;
    case 'linkPreview':
      return <LinkPreviewWidget data={w.data} />;
    case 'plan':
      return <PlanWidget data={w.data} id={w.id} onAction={onAction} />;
    case 'questionFlow':
      return <QuestionFlowWidget data={w.data} id={w.id} onAction={onAction} />;
    case 'codeBlock':
      return <CodeBlockWidget data={w.data} />;
    case 'terminal':
      return <TerminalWidget data={w.data} />;
    case 'messageDraft':
      return <MessageDraftWidget data={w.data} id={w.id} onAction={onAction} />;
    case 'stats':
      return <StatsWidget data={w.data} />;
    case 'optionList':
      return <OptionListWidget data={w.data} id={w.id} onAction={onAction} />;
    default:
      return null;
  }
}
