export type ValidationErrorInterfaceType = {
  'message': string;
  'path':    string;
};

export type ValidationResultInterfaceType = {
  'errors': ValidationErrorInterfaceType[];
  'valid':  boolean;
};
