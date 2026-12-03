// One honest sentence about how a ruling is made, used on the home page and /agent.
// Flip CRITIC_SHIPPED only when the second-model check is live in lib/extract and the worker.
export const CRITIC_SHIPPED = false;

export const HOW_IT_WORKS = CRITIC_SHIPPED
  ? "One model call reads each filing; code rules every claim; a second model call double-checks and routes disagreements to a person."
  : "One model call reads each filing, once; fixed, versioned code rules every claim it finds, and every hour re-rules them against the chain.";
