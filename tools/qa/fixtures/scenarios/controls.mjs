/** The controls inventory: what counts as a control, what does not, and what the report flags. */
export default {
  name: 'controls',
  url: 'tools/qa/fixtures/pages/controls.html',
  async run(t) {
    await t.step('inventory', async () => {
      const list = await t.controls();
      const by = (qa) => list.find((c) => c.qa === qa);
      t.expectEqual([by('named-ok').role, by('named-ok').name, by('named-ok').ok44], ['button', 'Named and labelled', true], 'named-ok');
      t.expectEqual(by('icon-no-name').name, '', 'icon button has no accessible name');
      t.expectEqual(by('tiny').ok44, false, 'tiny is smaller than 44x44');
      t.expectEqual(by('tiny').name, 'tiny', 'aria-label gives the name');
      t.expectEqual(by('disabled-one').disabled, true, 'disabled flag');
      t.expectEqual(by('pointer-div').source, 'pointer', 'cursor:pointer div is found');
      t.expectEqual(by('focus-div').source, 'tabindex', 'tabindex=0 div');
      t.expectEqual(by('tab-one').role, 'tab', 'role=tab');
      t.expectEqual(by('link-one').role, 'link', 'link');
      t.expectEqual(by('select-one').role, 'combobox', 'select');
      t.expectEqual(by('area-one').role, 'textbox', 'textarea');
      t.expectEqual(by('input-one').role, 'textbox', 'input');
      t.expectEqual(by('summary-one').role, 'button', 'summary');
      for (const hidden of ['not-a-control', 'hidden-one', 'inert-one']) t.expect(!by(hidden), `${hidden} is not a control`);
      t.expect(list.some((c) => !c.qa && c.name === 'No data-qa here'), 'a button without data-qa is listed');
      t.expectEqual(list.filter((c) => c.qa === 'dup').length, 2, 'both duplicates are listed');
    });
    await t.step('exercise one control', async () => {
      await t.page.click('qa=named-ok');
    });
  },
};
