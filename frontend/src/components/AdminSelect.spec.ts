import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AdminSelect from './AdminSelect.vue'

describe('AdminSelect', () => {
  it('preserves numeric option values when emitting update:modelValue', async () => {
    const wrapper = mount(AdminSelect, {
      props: {
        modelValue: null,
        placeholder: '请选择分类',
        options: [
          { label: '青铜器', value: 1 },
          { label: '玉器', value: 2 },
        ],
      },
    })

    const select = wrapper.get('select')
    expect((select.element as HTMLSelectElement).value).toBe('')
    expect(wrapper.find('option[disabled]').text()).toBe('请选择分类')

    await select.setValue('2')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([2])
  })

  it('supports string values and disabled state cleanly', async () => {
    const wrapper = mount(AdminSelect, {
      props: {
        modelValue: 'OPEN',
        disabled: true,
        options: [
          { label: '开放', value: 'OPEN' },
          { label: '关闭', value: 'CLOSED' },
        ],
      },
    })

    const select = wrapper.get('select')
    expect((select.element as HTMLSelectElement).disabled).toBe(true)
    expect((select.element as HTMLSelectElement).value).toBe('OPEN')
  })
})
