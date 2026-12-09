import { useAuthStore } from '@/stores/auth-store';

export type Permission = string;
/** UI-only gate; the backend enforces every permission independently. */
export const usePermission = () => {
  const perms = useAuthStore((s) => s.me?.permissions);
  return (p?: Permission | Permission[]) => {
    if (!p) return true;
    const list = Array.isArray(p) ? p : [p];
    return list.every((x) => perms?.includes(x));
  };
};
