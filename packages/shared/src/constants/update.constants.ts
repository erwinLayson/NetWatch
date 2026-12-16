export const ANDROID_UPDATE_PLATFORM = 'android' as const;

export const ANDROID_APPLICATION_ID = 'com.netwatch.mobile';

export const ANDROID_UPDATE_SIGNATURE_ALGORITHM = 'SHA256withRSA';

export const UPDATE_SIGNATURE_DOMAIN = 'netwatch-android-update-v1';

export const UPDATE_DOWNLOAD_DIRECTORY = 'updates';

export const UPDATE_PLUGIN_IDENTIFIER = 'netwatch-mobile';

export const UPDATE_PROGRESS_EVENT = 'update-progress';

export const ANDROID_UPDATE_PUBLIC_KEY_SPKI_BASE64 = 'MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA8R5XGqKbm7XSzBfmTaNLbURe8M2DpFRyW8iWj4jUaofLPsBzScy+AKxPt9eQcmVdtXQ6T/+6TaQNizwqQf6YxOKOxEie6kRp9ciLRa3Sx9u4AgEoy90wJjXI3iKieRMLmGk7QLCaYNuiBvMniuxvUr8iOtlyq06P+GRLHTFdh+7gnn57gefue2JRCVl7c29Ygz/yhNPJw3fzNPvxtHGHKR5yJ+2x85/QsTz/5WEaPSxdKX2zW7hS2j/LZNdz5mXxCgGRyqNVlfEeq5cD+VFt/fOgn9QPoIjwNxSwOW+tgPUzP6/7VRIlGgcWwNfGZSqqRGHcdLZx5l9EmwdkTniI9/+7JM0n2otj1jAIKMxlvfPJKjbuguzo60LfISIgr12cSwGFgAwo7UHjmYleUFKcl38di9KuqlU4xTOSwatbXuz06BjT/yXbQ99VDIPIjjjUCRkwMsCY09lTqfjDcggEJFnmEYxwHwdeYbs1Uj0iA5x9pdXuNAPK5eT2ERbiHnoTAgMBAAE=';

export function isUpdateSigningKeyConfigured(): boolean {
  return ANDROID_UPDATE_PUBLIC_KEY_SPKI_BASE64.trim().length > 0;
}
