// One honest sentence about how a ruling is made, used on the home page and /agent.
// Flip CRITIC_SHIPPED only when the second-model check is live in lib/extract and the worker.
export const CRITIC_SHIPPED = true;

export const HOW_IT_WORKS = CRITIC_SHIPPED
  ? "One model call reads each filing; code rules every claim; a second model call reviews Changed and Differs rulings after they are published, and a person sees any disagreement. It can't change a verdict."
  : "One model call reads each filing, once; fixed, versioned code rules every claim it finds, and the hourly runs re-rule them against the chain, oldest first.";
