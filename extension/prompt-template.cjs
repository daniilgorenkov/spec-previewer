const key = 'promptBuilder.architectureTemplate';

function createPromptTemplateStorage(state, defaults, maxLength) {
  return {
    read() {
      const value = state.get(key);
      return typeof value === 'string' && value.length <= maxLength ? value : defaults;
    },
    async save(value) {
      if (typeof value !== 'string' || value.length > maxLength) throw new Error('Invalid architecture template.');
      await state.update(key,value);
      return value;
    },
    async reset() {
      await state.update(key,undefined);
      return defaults;
    },
  };
}

module.exports = {createPromptTemplateStorage};
