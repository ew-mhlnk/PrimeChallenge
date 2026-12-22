import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const eslintConfig = [
  { ignores: [".next/**", "node_modules/**", "public/**"] },
  ...coreWebVitals,
  ...typescript,
  // Старые экраны часто ставят состояние в эффекте: видим это, но сборку не роняем
  { rules: { "react-hooks/set-state-in-effect": "warn" } },
];

export default eslintConfig;
