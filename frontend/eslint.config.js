import vue from 'eslint-plugin-vue';
export default [
  {ignores:['dist/**','node_modules/**']},
  ...vue.configs['flat/essential'],
  {files:['src/**/*.js','src/**/*.vue'],rules:{'no-unreachable':'error','no-dupe-keys':'error','no-duplicate-case':'error','no-constant-binary-expression':'error','vue/no-mutating-props':'error','vue/multi-word-component-names':'off'}},
  {files:['src/**/*.ts'],ignores:['**/*.ts']},
];
