<script setup lang="ts">
/**
 * 带兜底的历史配图。
 * 底层永远先渲染一张「姓名印章卡」（朝代 + 姓名首字），远程生成图加载完成后淡入覆盖。
 * 这样换卡时不会残留上一个人的图片，接口失败也只是留在印章卡，不会出现破图。
 */
import { ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    src: string
    name: string
    /** 印章卡下方的朝代/类别小字 */
    label?: string
    /** 图片裁切方式 */
    imgClass?: string
    /** 印章首字字号 */
    sealClass?: string
  }>(),
  {
    label: '',
    imgClass: 'object-cover',
    sealClass: 'text-3xl'
  }
)

const loaded = ref(false)
const failed = ref(false)

watch(
  () => props.src,
  () => {
    loaded.value = false
    failed.value = false
  }
)
</script>

<template>
  <div class="relative w-full h-full overflow-hidden">
    <div class="absolute inset-0 flex flex-col items-center justify-center bg-[#F3EFE4] text-[#8C7A5B] select-none">
      <span class="font-calligraphy leading-none" :class="sealClass">{{ name.charAt(0) }}</span>
      <span v-if="label" class="mt-1 text-[10px] tracking-[0.2em] opacity-70">{{ label }}</span>
    </div>
    <img
      v-if="src && !failed"
      :src="src"
      :alt="name"
      class="absolute inset-0 w-full h-full transition-opacity duration-500"
      :class="[imgClass, loaded ? 'opacity-100' : 'opacity-0']"
      @load="loaded = true"
      @error="failed = true"
    />
  </div>
</template>
