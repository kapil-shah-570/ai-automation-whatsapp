export const RESOURCE_LINK: Record<string, (id: string) => string> = {
  campaign: (id) => `/campaigns/${id}`, social_post: (id) => `/social-media?post=${id}`, marketing_content: (id) => `/marketing?content=${id}`, workflow: (id) => `/automation/runs/${id}`, ai_response: () => '/conversations',
};
