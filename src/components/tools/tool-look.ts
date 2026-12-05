import type { ComponentProps } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';

import type { DeclarativeTool } from '@/lib/tools/types';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type ToolLook = {
  icon: IconName;
  iconColor: string;
  kicker: string;
  subtitle: string;
};

export function lookFor(tool: Pick<DeclarativeTool, 'id' | 'name' | 'description' | 'steps'>): ToolLook {
  if (tool.id === 'builtin-web-search' || tool.name === 'web_search') {
    return {
      icon: 'globe-outline',
      iconColor: '#93C5FD',
      kicker: 'Live web',
      subtitle: tool.description || 'News, scores, and facts.',
    };
  }
  if (tool.id === 'builtin-weather' || tool.name === 'get_weather') {
    return {
      icon: 'sunny-outline',
      iconColor: '#FDE68A',
      kicker: 'Forecast',
      subtitle: tool.description || 'Uses GPS when you say nearby.',
    };
  }
  return {
    icon: 'construct-outline',
    iconColor: '#E5E5EA',
    kicker: 'Yours',
    subtitle: tool.description || 'Your custom tool.',
  };
}
