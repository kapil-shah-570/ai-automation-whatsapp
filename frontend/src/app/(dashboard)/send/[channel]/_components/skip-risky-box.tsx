import { Card, CardBody, Switch } from '@/components/ui';
import { formatNumber } from '@/lib/utils';

/** Leave out addresses that may come back. Too many returned emails make Gmail distrust the sender. */
export const SkipRiskyBox = ({ count, on, setOn }: { count: number; on: boolean; setOn: (v: boolean) => void }) => (
  <Card><CardBody>
    <Switch label="Also skip risky addresses" checked={on} onChange={setOn} description={`${formatNumber(count)} selected ${count === 1 ? 'address' : 'addresses'} may come back (typing mistake or weak domain). Skipping protects your sender name.`} />
  </CardBody></Card>
);
