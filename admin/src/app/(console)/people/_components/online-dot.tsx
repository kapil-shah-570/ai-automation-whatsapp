/** Green when the person is online now, grey otherwise. */
export const OnlineDot = ({ on }: { on: boolean }) => <span className={`inline-block h-2.5 w-2.5 rounded-full ${on ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-600'}`} aria-label={on ? 'online' : 'offline'} />;
