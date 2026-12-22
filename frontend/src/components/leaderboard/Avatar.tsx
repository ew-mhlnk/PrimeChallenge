const GRADIENTS = [
  'bg-gradient-to-br from-[#141E30] to-[#243B55]', 'bg-gradient-to-br from-[#232526] to-[#414345]',
  'bg-gradient-to-br from-[#1e130c] to-[#9a8478]', 'bg-gradient-to-br from-[#000000] to-[#434343]',
  'bg-gradient-to-br from-[#16222A] to-[#3A6073]', 'bg-gradient-to-br from-[#191654] to-[#43C6AC]',
];
const SIZES = { sm: 'w-10 h-10 text-xs', md: 'w-12 h-12 text-sm', lg: 'w-16 h-16 text-lg' };
const RINGS: Record<number, string> = {
  1: 'ring-[#FFD700] shadow-[0_0_15px_rgba(255,215,0,0.3)]',
  2: 'ring-[#C0C0C0] shadow-[0_0_10px_rgba(192,192,192,0.2)]',
  3: 'ring-[#CD7F32] shadow-[0_0_10px_rgba(205,127,50,0.2)]',
};

/** Кружок с инициалами игрока в рейтингах; у первых трёх мест — обводка цвета медали. */
export function Avatar({ user, size = 'md', rank = 0 }: {
  user: { user_id: number; username: string }; size?: keyof typeof SIZES; rank?: number;
}) {
  return (
    <div className={`${SIZES[size]} rounded-full flex items-center justify-center font-bold text-white/90 ring-1 ${RINGS[rank] || 'ring-white/10'} ${GRADIENTS[user.user_id % GRADIENTS.length]} relative z-10`}>
      {user.username.slice(0, 2).toUpperCase()}
    </div>
  );
}
