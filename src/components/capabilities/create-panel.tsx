import { HubBottomPanel, type HubPanelOption } from '@/components/hub/bottom-panel';

export type ExtraPill = HubPanelOption;

type Props = {
  visible: boolean;
  onClose: () => void;
  options: HubPanelOption[];
};

export function CreateCapabilityPanel({ visible, onClose, options }: Props) {
  return (
    <HubBottomPanel
      visible={visible}
      title="What are we building?"
      subtitle="Pick how you want to create — you can always edit blocks later."
      onClose={onClose}
      options={options}
    />
  );
}
