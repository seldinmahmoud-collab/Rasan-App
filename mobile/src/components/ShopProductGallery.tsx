import { Image } from 'expo-image';
import { useState } from 'react';
import {
  FlatList,
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import type { ProductPhoto } from '../data/types';
import { homeColors as palette } from '../theme';
import { TypographyText as Text } from './TypographyText';

export function ShopProductGallery({
  photos,
  style,
  priority = 'low',
}: {
  photos: ProductPhoto[];
  style: StyleProp<ViewStyle>;
  priority?: 'low' | 'normal' | 'high';
}) {
  const [width, setWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedPhotos, setFailedPhotos] = useState<Set<string>>(() => new Set());
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const onScroll = (event: { nativeEvent: { contentOffset: { x: number } } }) => {
    if (width > 0) setActiveIndex(Math.round(event.nativeEvent.contentOffset.x / width));
  };

  return (
    <View style={[styles.gallery, style]} onLayout={onLayout}>
      {width > 0 && photos.length > 0 ? (
        <FlatList
          data={photos}
          horizontal
          pagingEnabled
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          windowSize={3}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(photo, index) => `${photo.url}-${index}`}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          onMomentumScrollEnd={onScroll}
          accessibilityLabel="Product photo gallery"
          renderItem={({ item }) => (
            <View style={{ width, height: '100%' }}>
              {failedPhotos.has(item.url) ? (
                <View style={[StyleSheet.absoluteFill, styles.fallback]}>
                  <Text style={styles.fallbackWordmark} accessible accessibilityLabel={item.altText || 'RASAN'}>
                    RASAN
                  </Text>
                </View>
              ) : (
                <Image
                  source={{ uri: item.url }}
                  style={StyleSheet.absoluteFill}
                  contentFit="contain"
                  cachePolicy="memory-disk"
                  transition={160}
                  priority={priority}
                  recyclingKey={item.url}
                  onError={() => setFailedPhotos((current) => new Set(current).add(item.url))}
                  accessible
                  accessibilityLabel={item.altText}
                />
              )}
            </View>
          )}
        />
      ) : (
        <View style={styles.fallback}>
          <Text style={styles.fallbackWordmark}>RASAN</Text>
        </View>
      )}
      {photos.length > 1 ? (
        <View pointerEvents="none" style={styles.galleryDots}>
          {photos.map((photo, index) => (
            <View
              key={`${photo.url}-dot-${index}`}
              style={[styles.galleryDot, index === activeIndex && styles.galleryDotActive]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gallery: { overflow: 'hidden', backgroundColor: palette.deep },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  fallbackWordmark: { color: palette.gold, fontSize: 12, fontWeight: '700', letterSpacing: 4 },
  galleryDots: {
    position: 'absolute',
    bottom: 10,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
  },
  galleryDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.5)' },
  galleryDotActive: { width: 15, backgroundColor: palette.gold },
});
