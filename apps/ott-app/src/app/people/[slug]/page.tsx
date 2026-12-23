import { pageFor } from '../../directory/page-for';
import { slugsOf } from '../../lib/built';

const { Page, generateMetadata } = pageFor('person');

export const dynamicParams = false;
export const generateStaticParams = () => slugsOf('person');
export { generateMetadata };
export default Page;
