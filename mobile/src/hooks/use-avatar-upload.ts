import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';

import { api, ApiError } from '@/lib/api';
import { UI_MESSAGES } from '@travel-board/shared';
import { queryKeys } from '@/lib/query-keys';
import { prepareImageForUpload } from '@/lib/image-upload';

/**
 * Avatar pick → upload → `PATCH /users/me`, shared by Settings and Profile
 * so the flow (and its error handling) lives in exactly one place.
 */
export function useAvatarUpload(onUploaded?: () => Promise<void> | void) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async ({ field, asset }: {
      field: 'avatarUrl' | 'bannerUrl';
      asset: { uri: string; name: string; type: string };
    }) => {
      const { url } = await api.uploadImage(asset);
      return api.updateMyProfile({ [field]: url });
    },
    onSuccess: async ({ user }) => {
      setError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.me() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.profile(user.id) }),
      ]);
      if (onUploaded) await onUploaded();
    },
    onError: (err: Error, { field }) => {
      setError(
        err instanceof ApiError
          ? err.message
          : field === 'avatarUrl' ? UI_MESSAGES.SETTINGS.AVATAR_UPLOAD_FAILED : UI_MESSAGES.SETTINGS.BANNER_UPLOAD_FAILED,
      );
    },
  });

  const pick = async (field: 'avatarUrl' | 'bannerUrl') => {
    setError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: field === 'avatarUrl',
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const resized = await prepareImageForUpload(asset);
      const converted = resized.uri !== asset.uri;
      mutation.mutate({ field, asset: {
        uri: resized.uri,
        name: converted ? 'profile.jpg' : asset.fileName ?? 'profile.jpg',
        type: converted ? 'image/jpeg' : asset.mimeType ?? 'image/jpeg',
      } });
    } catch {
      setError(field === 'avatarUrl' ? UI_MESSAGES.SETTINGS.AVATAR_UPLOAD_FAILED : UI_MESSAGES.SETTINGS.BANNER_UPLOAD_FAILED);
    }
  };

  return { pickAvatar: () => pick('avatarUrl'), pickBanner: () => pick('bannerUrl'), uploading: mutation.isPending, error };
}
