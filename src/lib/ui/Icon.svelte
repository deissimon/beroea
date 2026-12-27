<script lang="ts">
  let { name, size = 18 }: { name: string; size?: number } = $props();
  const P: Record<string, string> = {
    bible: 'M4 5.5C6.5 4 9.5 4 12 5.8c2.5-1.8 5.5-1.8 8-.3v13c-2.5-1.5-5.5-1.5-8 .3-2.5-1.8-5.5-1.8-8-.3zM12 5.8v13',
    guide: 'M5 4h14v16H5zM8.5 8.5h7M8.5 12h7M8.5 15.5h4', search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
    word: 'M5 19 10.5 5h1.5L17.5 19M7.2 14h8M20 8v11', entity: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20c.8-4 3.8-6 7.5-6s6.700 2 7.500 6',
    atlas: 'M12 21s-6.500-6-6.500-11a6.500 6.500 0 0 1 13 0c0 5-6.500 11-6.500 11zM12 7.700a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600z', library: 'M5 4v16M9 4v16M13 4.500l5 15M5 4h4M5 20h4',
    notes: 'M4 20l1-4L16.500 4.500l3 3L8 19zM14 7l3 3', plan: 'M5 6h14v14H5zM5 10h14M9 3.500V7M15 3.500V7M9 15l2 2 4-4', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.800v4.400M9 14.800v4.400',
    back: 'M14.500 5.500 8 12l6.500 6.500', fwd: 'M9.500 5.500 16 12l-6.500 6.500', close: 'M6.500 6.500l11 11M17.500 6.500l-11 11', link: 'M10 14l4-4M8.500 11 6 13.500a3.200 3.200 0 0 0 4.500 4.500L13 15.500M15.500 13l2.500-2.500A3.200 3.200 0 0 0 13.500 6L11 8.500',
    plus: 'M12 5v14M5 12h14', copy: 'M9 9h10v11H9zM15 9V4H5v11h4', trash: 'M5 7h14M9 7V4.500h6V7M7 7l1 13h8l1-13', check: 'M5 12.500l4.500 4.500L19 7.500', text: 'M5 6h14M5 10h14M5 14h14M5 18h9', lines: 'M8 6h11M8 12h11M8 18h11M4.500 6h.1M4.500 12h.1M4.500 18h.1', inter: 'M4 6h6M14 6h6M4 11h6M14 11h6M4 18h16', help: 'M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 17.500v.1',
  };
</script>
<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={P[name]} /></svg>
