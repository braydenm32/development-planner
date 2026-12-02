// Text and attribute values for the XML files written here (the 3D print's .3mf, the model's .dae).

/** `s` safe inside XML text or a double-quoted attribute. */
export const escapeXml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
