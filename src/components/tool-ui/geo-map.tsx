import { ChatMap } from '@/components/chat-map';
import { WidgetChrome } from '@/components/tool-ui/chrome';
import type { GeoMapData } from '@/lib/widgets/kinds';

export function GeoMapWidget({ data }: { data: GeoMapData }) {
  return (
    <WidgetChrome kicker="Map" title={data.title}>
      <ChatMap
        places={data.markers.map((m) => ({
          latitude: m.lat,
          longitude: m.lng,
          title: m.label ?? data.title ?? 'Place',
        }))}
      />
    </WidgetChrome>
  );
}
